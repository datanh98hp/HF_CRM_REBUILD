import { BadRequestException, Injectable, Logger, NotFoundException, ValidationPipe } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { Prisma } from '../generated/prisma/client.js';
import type { ActorContext, ActorRequest } from '../common/actor-context.js';
import { AccessControlService } from '../access-control/access-control.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { CustomersService } from '../customers/customers.service.js';
import { RuntimeConfigService } from '../runtime-config/runtime-config.service.js';
import { CreateCustomerDto, CreateLoanRequestDto } from '../customers/customer.dto.js';
import type { CreateWebhookConfigDto, UpdateWebhookConfigDto, WebhookCallsQueryDto } from './webhooks.dto.js';
import { WebhookQueueService } from './webhook-queue.service.js';

const digest = (value: string) => createHash('sha256').update(value).digest('hex');

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(private readonly prisma: PrismaService, private readonly access: AccessControlService, private readonly customers: CustomersService, private readonly runtimeConfig: RuntimeConfigService, private readonly queue: WebhookQueueService) {}

  async createConfig(actor: ActorContext, dto: CreateWebhookConfigDto) {
    await this.assertPermission(actor.id, 'webhooks.manage');
    const eventPermission = dto.eventType === 'CREATE_CUSTOMER' ? 'customers.manage' : 'loan-requests.manage';
    if (!(await this.access.hasPermission(actor.id, eventPermission))) await this.access.assertPermission(actor.id, eventPermission);
    const apiKey = `whk_${randomBytes(32).toString('base64url')}`;
    const config = await this.prisma.webhookConfig.create({ data: { name: dto.name.trim(), eventType: dto.eventType, branchId: null, endpointKey: randomUUID(), apiKeyHash: digest(apiKey), apiKeyEncrypted: this.encrypt(apiKey), createdById: actor.id } });
    return { ...this.publicConfig(config), apiKey, endpoint: `/api/v1/webhooks/incoming/${config.endpointKey}` };
  }

  async listConfigs(actor: ActorContext) {
    await this.assertPermission(actor.id, 'webhooks.read');
    return (await this.prisma.webhookConfig.findMany({ orderBy: { createdAt: 'desc' }, include: { _count: { select: { calls: true } } } })).map((row) => ({ ...this.publicConfig(row), callsCount: row._count.calls }));
  }

  async updateConfig(actor: ActorContext, id: string, dto: UpdateWebhookConfigDto) {
    await this.assertPermission(actor.id, 'webhooks.manage');
    const current = await this.prisma.webhookConfig.findUnique({ where: { id } });
    if (!current || current.deletedAt) throw new NotFoundException({ code: 'WEBHOOK_CONFIG_NOT_FOUND' });
    const row = await this.prisma.webhookConfig.update({ where: { id }, data: { ...(dto.name ? { name: dto.name.trim() } : {}), ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}) } });
    return this.publicConfig(row);
  }

  async deleteConfig(actor: ActorContext, id: string) {
    await this.assertPermission(actor.id, 'webhooks.manage');
    const current = await this.prisma.webhookConfig.findFirst({ where: { id, deletedAt: null } });
    if (!current) throw new NotFoundException({ code: 'WEBHOOK_CONFIG_NOT_FOUND' });
    await this.prisma.webhookConfig.update({ where: { id }, data: { isActive: false, deletedAt: new Date() } });
    return { success: true };
  }

  async getApiKey(actor: ActorContext, id: string) {
    await this.assertPermission(actor.id, 'webhooks.manage');
    const config = await this.prisma.webhookConfig.findFirst({ where: { id, deletedAt: null }, select: { apiKeyEncrypted: true } });
    if (!config) throw new NotFoundException({ code: 'WEBHOOK_CONFIG_NOT_FOUND' });
    if (!config.apiKeyEncrypted) throw new BadRequestException({ code: 'WEBHOOK_API_KEY_ROTATION_REQUIRED' });
    return { apiKey: this.decrypt(config.apiKeyEncrypted) };
  }

  async rotateApiKey(actor: ActorContext, id: string) {
    await this.assertPermission(actor.id, 'webhooks.manage');
    const current = await this.prisma.webhookConfig.findFirst({ where: { id, deletedAt: null }, select: { id: true } });
    if (!current) throw new NotFoundException({ code: 'WEBHOOK_CONFIG_NOT_FOUND' });
    const apiKey = `whk_${randomBytes(32).toString('base64url')}`;
    await this.prisma.webhookConfig.update({ where: { id }, data: { apiKeyHash: digest(apiKey), apiKeyEncrypted: this.encrypt(apiKey) } });
    return { apiKey };
  }

  async listCalls(actor: ActorContext, query: WebhookCallsQueryDto) {
    await this.assertPermission(actor.id, 'webhooks.read');
    const page = query.page ?? 1; const pageSize = query.pageSize ?? 25; const search = query.search?.trim();
    const where: Prisma.WebhookCallWhereInput = {
      ...(query.configId ? { configId: query.configId } : {}),
      ...(query.result === 'success' ? { success: true } : {}),
      ...(query.result === 'failed' ? { success: false, statusCode: { not: 202 } } : {}),
      ...(query.from || query.to ? { createdAt: { ...(query.from ? { gte: new Date(query.from) } : {}), ...(query.to ? { lte: new Date(query.to) } : {}) } } : {}),
      ...(query.eventType ? { config: { eventType: query.eventType } } : {}),
      ...(search ? { OR: [{ requestId: { contains: search, mode: 'insensitive' } }, { errorCode: { contains: search, mode: 'insensitive' } }, { requestBody: { contains: search, mode: 'insensitive' } }] } : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.webhookCall.count({ where }),
      this.prisma.webhookCall.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize, include: { config: { select: { name: true, eventType: true, endpointKey: true } } } }),
    ]);
    return { items: rows, page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
  }

  async getCall(actor: ActorContext, id: string) {
    await this.assertPermission(actor.id, 'webhooks.read');
    const row = await this.prisma.webhookCall.findUnique({ where: { id }, include: { config: { select: { name: true, eventType: true, endpointKey: true } } } });
    if (!row) throw new NotFoundException({ code: 'WEBHOOK_CALL_NOT_FOUND' });
    return row;
  }

  async receive(endpointKey: string, apiKey: string | undefined, body: unknown, request: ActorRequest) {
    const config = await this.prisma.webhookConfig.findUnique({ where: { endpointKey } });
    const suppliedHash = digest(apiKey ?? '');
    const valid = Boolean(config && apiKey && timingSafeEqual(Buffer.from(config.apiKeyHash), Buffer.from(suppliedHash)) && config.isActive && !config.deletedAt);
    if (!valid || !config) {
      this.logger.warn(`Rejected webhook authentication (endpointKey=${endpointKey.slice(0, 8)}, sourceIp=${request.ip?.slice(0, 64) ?? 'unknown'})`);
      return { statusCode: 401, body: { code: 'WEBHOOK_AUTH_INVALID' } };
    }
    const requestId = randomUUID();
    const requestBody = request.rawBody?.toString('utf8') ?? JSON.stringify(body ?? null);
    try {
      const user = await this.prisma.user.findFirst({ where: { id: config.createdById, status: 'ACTIVE', deletedAt: null }, select: { id: true } });
      if (!user) throw new BadRequestException({ code: 'WEBHOOK_ACTOR_UNAVAILABLE' });
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadRequestException({ code: 'WEBHOOK_BODY_INVALID' });
      await this.validateIncomingPayload(config.eventType, body as Record<string, unknown>, user.id);
    } catch (error) {
      const failure = this.failureFrom(error);
      await this.prisma.webhookCall.create({ data: { configId: config.id, requestId, method: 'POST', sourceIp: request.ip?.slice(0, 64), sourceHost: this.requestHost(request), requestBody, responseBody: JSON.stringify(failure.body), statusCode: failure.statusCode, success: false, errorCode: failure.errorCode, durationMs: 0 } });
      return { statusCode: failure.statusCode, body: failure.body };
    }
    const queuedBody = { success: true, queued: true, requestId };
    const call = await this.prisma.webhookCall.create({ data: { configId: config.id, requestId, method: 'POST', sourceIp: request.ip?.slice(0, 64), sourceHost: this.requestHost(request), requestBody, responseBody: JSON.stringify(queuedBody), statusCode: 202, success: false, errorCode: null, durationMs: 0 } });
    try {
      await this.queue.enqueueCall(call.id);
    } catch (error) {
      const isFull = error instanceof Error && error.message === 'WEBHOOK_QUEUE_FULL';
      const failure = { statusCode: 503, errorCode: isFull ? 'WEBHOOK_QUEUE_FULL' : 'WEBHOOK_QUEUE_UNAVAILABLE' };
      const response = { code: failure.errorCode, requestId };
      await this.prisma.webhookCall.update({ where: { id: call.id }, data: { responseBody: JSON.stringify(response), statusCode: failure.statusCode, success: false, errorCode: failure.errorCode, durationMs: 0 } });
      if (!isFull) this.logger.error('Failed to enqueue webhook call', error instanceof Error ? error.name : 'UnknownError');
      return { statusCode: failure.statusCode, body: response };
    }
    return { statusCode: 202, body: queuedBody };
  }

  async processQueuedCall(callId: string): Promise<void> {
    const call = await this.prisma.webhookCall.findUnique({ where: { id: callId }, include: { config: true } });
    if (!call || call.statusCode !== 202 || call.success) return;
    const startedAt = Date.now();
    try {
      const user = await this.prisma.user.findFirst({ where: { id: call.config.createdById, status: 'ACTIVE', deletedAt: null }, select: { id: true } });
      if (!user) throw new BadRequestException({ code: 'WEBHOOK_ACTOR_UNAVAILABLE' });
      const payload = JSON.parse(call.requestBody) as unknown;
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new BadRequestException({ code: 'WEBHOOK_BODY_INVALID' });
      const record = payload as Record<string, unknown>;
      const actor: ActorContext = { id: user.id, type: 'STAFF' };
      const request: ActorRequest = { headers: {}, params: {}, ip: call.sourceIp ?? undefined, body: payload, actor };
      const dto = await this.validateIncomingPayload(call.config.eventType, record, user.id);
      const result = call.config.eventType === 'CREATE_CUSTOMER'
        ? await this.customers.create(actor, dto as CreateCustomerDto, request)
        : await this.customers.createLoanRequest(actor, dto as CreateLoanRequestDto, request);
      const responseBody = { success: true, data: result, requestId: call.requestId };
      await this.prisma.webhookCall.update({ where: { id: call.id }, data: { responseBody: JSON.stringify(responseBody), statusCode: 201, success: true, errorCode: null, durationMs: Date.now() - startedAt } });
    } catch (error) {
      const failure = this.failureFrom(error);
      await this.prisma.webhookCall.update({ where: { id: call.id }, data: { responseBody: JSON.stringify(failure.body), statusCode: failure.statusCode, success: false, errorCode: failure.errorCode, durationMs: Date.now() - startedAt } });
    }
  }

  private async validateIncomingPayload(eventType: string, payload: Record<string, unknown>, managerUserId: string) {
    if (eventType === 'CREATE_CUSTOMER') {
      const customerPayload = { ...payload };
      if (customerPayload.branchId === undefined || customerPayload.branchId === null) customerPayload.branchId = await this.ensureSystemBranch(managerUserId);
      return new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }).transform(customerPayload, { type: 'body', metatype: CreateCustomerDto }) as Promise<CreateCustomerDto>;
    }
    const loanRequestPayload = { ...payload };
    if ((loanRequestPayload.customerId === undefined || loanRequestPayload.customerId === null) && (loanRequestPayload.branchId === undefined || loanRequestPayload.branchId === null)) {
      loanRequestPayload.branchId = await this.ensureSystemBranch(managerUserId);
    }
    return new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }).transform(loanRequestPayload, { type: 'body', metatype: CreateLoanRequestDto }) as Promise<CreateLoanRequestDto>;
  }

  private failureFrom(error: unknown) {
    const statusCode = typeof (error as { getStatus?: () => number })?.getStatus === 'function' ? (error as { getStatus: () => number }).getStatus() : 500;
    const response = (error as { getResponse?: () => unknown })?.getResponse?.();
    const errorCode = typeof response === 'object' && response !== null && 'code' in response ? String((response as { code: unknown }).code) : 'WEBHOOK_PROCESSING_FAILED';
    return { statusCode, errorCode, body: typeof response === 'object' && response !== null ? response : { code: errorCode } };
  }

  private requestHost(request: ActorRequest): string | null {
    const host = request.headers.host;
    const value = Array.isArray(host) ? host[0] : host;
    return value?.trim().slice(0, 255) || null;
  }

  private publicConfig(row: { id: string; name: string; eventType: string; endpointKey: string; branchId: string | null; apiKeyEncrypted: string | null; isActive: boolean; deletedAt: Date | null; createdAt: Date; updatedAt: Date }) {
    return { id: row.id, name: row.name, eventType: row.eventType, endpointKey: row.endpointKey, endpoint: `/api/v1/webhooks/incoming/${row.endpointKey}`, isActive: row.isActive, hasApiKey: Boolean(row.apiKeyEncrypted), deletedAt: row.deletedAt, createdAt: row.createdAt, updatedAt: row.updatedAt };
  }

  private async ensureSystemBranch(managerUserId: string) {
    const existing = await this.prisma.branch.findFirst({
      where: {
        deletedAt: null,
        OR: [
          { code: 'SYSTEM' },
          { name: { equals: 'H\u1ec7 th\u1ed1ng', mode: 'insensitive' } },
        ],
      },
      select: { id: true, managerUserId: true, status: true },
    });
    if (existing) {
      if (existing.status !== 'ACTIVE' || !existing.managerUserId) {
        await this.prisma.branch.update({
          where: { id: existing.id },
          data: { status: 'ACTIVE', managerUserId: existing.managerUserId ?? managerUserId },
        });
      }
      return existing.id;
    }

    const branch = await this.prisma.branch.upsert({
      where: { code: 'SYSTEM' },
      create: { code: 'SYSTEM', name: 'H\u1ec7 th\u1ed1ng', status: 'ACTIVE', managerUserId },
      update: { name: 'H\u1ec7 th\u1ed1ng', status: 'ACTIVE', managerUserId, deletedAt: null },
      select: { id: true },
    });
    return branch.id;
  }

  private encryptionKey() {
    return createHash('sha256').update(`finance-crm:webhook-api-key:${this.runtimeConfig.value.authAccessTokenSecret}`).digest();
  }

  private encrypt(value: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey(), iv);
    const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
  }

  private decrypt(value: string) {
    const packed = Buffer.from(value, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', this.encryptionKey(), packed.subarray(0, 12));
    decipher.setAuthTag(packed.subarray(12, 28));
    return Buffer.concat([decipher.update(packed.subarray(28)), decipher.final()]).toString('utf8');
  }

  private async assertPermission(actorId: string, permission: 'webhooks.read' | 'webhooks.manage') {
    if (await this.access.hasPermission(actorId, permission) || await this.access.hasPermission(actorId, 'roles.manage')) return;
    await this.access.assertPermission(actorId, permission);
  }
}
