import { BadRequestException, Injectable, NotFoundException, ValidationPipe } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { Prisma } from '../generated/prisma/client.js';
import type { ActorContext, ActorRequest } from '../common/actor-context.js';
import { AccessControlService } from '../access-control/access-control.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { CustomersService } from '../customers/customers.service.js';
import { RuntimeConfigService } from '../runtime-config/runtime-config.service.js';
import { CreateCustomerDto, CreateLoanRequestDto } from '../customers/customer.dto.js';
import type { CreateWebhookConfigDto, UpdateWebhookConfigDto, WebhookCallsQueryDto } from './webhooks.dto.js';

const digest = (value: string) => createHash('sha256').update(value).digest('hex');

@Injectable()
export class WebhooksService {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessControlService, private readonly customers: CustomersService, private readonly runtimeConfig: RuntimeConfigService) {}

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
      ...(query.result ? { success: query.result === 'success' } : {}),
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
      const bodyText = request.rawBody?.toString('utf8') ?? JSON.stringify(body ?? null);
      if (config) await this.prisma.webhookCall.create({ data: { configId: config.id, requestId: randomUUID(), method: 'POST', sourceIp: request.ip?.slice(0, 64), requestBody: bodyText, responseBody: JSON.stringify({ code: 'WEBHOOK_AUTH_INVALID' }), statusCode: 401, success: false, errorCode: 'WEBHOOK_AUTH_INVALID', durationMs: 0 } });
      return { statusCode: 401, body: { code: 'WEBHOOK_AUTH_INVALID' } };
    }
    const requestId = randomUUID(); const startedAt = Date.now(); const requestBody = request.rawBody?.toString('utf8') ?? JSON.stringify(body ?? null);
    let responseBody = ''; let statusCode = 201; let errorCode: string | null = null;
    try {
      const user = await this.prisma.user.findFirst({ where: { id: config.createdById, status: 'ACTIVE', deletedAt: null }, select: { id: true } });
      if (!user) throw new BadRequestException({ code: 'WEBHOOK_ACTOR_UNAVAILABLE' });
      const actor: ActorContext = { id: user.id, type: 'STAFF' };
      const syntheticRequest: ActorRequest = { headers: request.headers, params: request.params, ip: request.ip, body, actor };
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadRequestException({ code: 'WEBHOOK_BODY_INVALID' });
      const payload = body as Record<string, unknown>;
      if (config.eventType === 'CREATE_CUSTOMER') {
        const customerPayload = { ...payload };
        if (customerPayload.branchId === undefined || customerPayload.branchId === null) {
          customerPayload.branchId = await this.ensureSystemBranch(user.id);
        }
        const dto = await new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }).transform(customerPayload, { type: 'body', metatype: CreateCustomerDto }) as CreateCustomerDto;
        const result = await this.customers.create(actor, dto, syntheticRequest);
        responseBody = JSON.stringify({ success: true, data: result, requestId });
      } else {
        const loanRequestPayload = { ...payload };
        if ((loanRequestPayload.customerId === undefined || loanRequestPayload.customerId === null) && (loanRequestPayload.branchId === undefined || loanRequestPayload.branchId === null)) {
          loanRequestPayload.branchId = await this.ensureSystemBranch(user.id);
        }
        const dto = await new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }).transform(loanRequestPayload, { type: 'body', metatype: CreateLoanRequestDto }) as CreateLoanRequestDto;
        const result = await this.customers.createLoanRequest(actor, dto, syntheticRequest);
        responseBody = JSON.stringify({ success: true, data: result, requestId });
      }
    } catch (error) {
      statusCode = typeof (error as { getStatus?: () => number })?.getStatus === 'function' ? (error as { getStatus: () => number }).getStatus() : 500;
      const response = (error as { getResponse?: () => unknown })?.getResponse?.();
      errorCode = typeof response === 'object' && response !== null && 'code' in response ? String((response as { code: unknown }).code) : 'WEBHOOK_PROCESSING_FAILED';
      responseBody = JSON.stringify(typeof response === 'object' && response !== null ? response : { code: errorCode });
    }
    const success = statusCode >= 200 && statusCode < 300;
    await this.prisma.webhookCall.create({ data: { configId: config.id, requestId, method: 'POST', sourceIp: request.ip?.slice(0, 64), requestBody, responseBody, statusCode, success, errorCode, durationMs: Date.now() - startedAt } });
    return { statusCode, body: JSON.parse(responseBody) as unknown };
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
