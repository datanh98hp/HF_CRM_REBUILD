import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AccessScope,
  DuplicateReviewStatus,
  LoanContractStatus,
  LoanProductStatus,
  LoanRequestSource,
  Prisma,
} from '../generated/prisma/client.js';
import { AccessControlService } from '../access-control/access-control.service.js';
import { ActorContext, ActorRequest } from '../common/actor-context.js';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../database/prisma.service.js';
import {
  AssignCustomerDto,
  BulkAssignCustomersDto,
  ChangeCustomerStatusDto,
  CreateCustomerStatusDto,
  CreateCustomerDto,
  CreateLoanContractDto,
  CreateLoanContractDisbursementDto,
  CreateLoanProductDto,
  ContractListQueryDto,
  ExternalLoanContractDto,
  CreateLoanRequestDto,
  CalculateLoanProductDto,
  CustomerListQueryDto,
  LoanProductListQueryDto,
  LoanRequestListQueryDto,
  ResolveDuplicateDto,
  ReorderCustomerStatusesDto,
  SetLoanProductFormulaDto,
  SetLoanProductStatusDto,
  UpdateLoanContractDto,
  UpdateLoanProductDto,
  UpdateCustomerDto,
  UpdateCustomerStatusDto,
  UpdateCustomerStatusWorkflowDto,
  UpdateLoanRequestStatusDto,
} from './customer.dto.js';
import { normalizeVietnamesePhone, normalizeVietnamesePhoneSearch } from './phone-normalizer.js';
import { normalizeCustomerEmail, normalizeCustomerName } from './customer-normalization.js';
import { ContractDocumentStorageService } from './contract-document-storage.service.js';
import {
  evaluateLoanFormula,
  LoanFormulaError,
  normalizeLoanFormulaInputs,
  validateLoanFormula,
  validateLoanFormulaVariables,
} from './loan-formula.js';

type CustomerRecord = Prisma.CustomerGetPayload<{
  include: { assignments: { where: { endedAt: null }; select: { adviserId: true; assignedAt: true } } };
}>;
type CustomerAccessRecord = {
  id: string;
  createdById: string | null;
  branchId: string;
  assignments: { adviserId: string }[];
};
type CustomerListRecord = Prisma.CustomerGetPayload<{
  include: {
    assignments: { where: { endedAt: null }; select: { adviserId: true; assignedAt: true } };
    _count: { select: { contracts: true } };
  };
}>;

function requestId(request?: ActorRequest): string | null {
  const value = request?.headers['x-request-id'];
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

function contractDateCode(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('day')}_${part('month')}_${part('year')}_${part('hour')}_${part('minute')}`;
}

const paymentMethodValues = ['MONTHLY_INTEREST_PRINCIPAL_END', 'PRINCIPAL_AND_INTEREST', 'PRINCIPAL_GRACE'] as const;
const defaultLoanInterestFormula = 'principal * annualRatePercent / 100 * termMonths / 12';
const defaultLoanMonthlyPaymentFormula = '(principal + principal * annualRatePercent / 100 * termMonths / 12) / termMonths';

function isRealEstateLoanType(value: string | null | undefined) {
  const normalized = (value ?? '').replace(/[đĐ]/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('vi-VN');
  return normalized.includes('bat dong san') || /\bbds\b/.test(normalized) || normalized.includes('hoan von');
}

function validatePaymentMethod(paymentMethod: string | null | undefined, graceMonths: number | null | undefined, loanType: string | null | undefined) {
  if (paymentMethod && !paymentMethodValues.includes(paymentMethod as typeof paymentMethodValues[number])) {
    throw new BadRequestException({ code: 'LOAN_CONTRACT_PAYMENT_METHOD_INVALID' });
  }
  const isRealEstate = isRealEstateLoanType(loanType);
  if (isRealEstate && paymentMethod !== 'PRINCIPAL_GRACE') {
    throw new BadRequestException({ code: 'REAL_ESTATE_PRINCIPAL_GRACE_REQUIRED' });
  }
  if (paymentMethod === 'PRINCIPAL_GRACE') {
    if (!isRealEstate) throw new BadRequestException({ code: 'PRINCIPAL_GRACE_REAL_ESTATE_ONLY' });
    if (graceMonths !== 12 && graceMonths !== 24) throw new BadRequestException({ code: 'PRINCIPAL_GRACE_TERM_REQUIRED' });
  } else if (graceMonths !== null && graceMonths !== undefined) {
    throw new BadRequestException({ code: 'PRINCIPAL_GRACE_TERM_NOT_ALLOWED' });
  }
}

const customContractLoanTypes = new Set([
  'Gói hỗ trợ mua sắm tiêu dùng',
  'Gói hỗ trợ ngắn hạn',
  'Gói hỗ trợ thế chấp bất động sản',
  'Gói sản phẩm trung, dài hạn',
  'Vay thế chấp mua xe ô tô',
]);

const WINDOWS_1252_HIGH_CHARACTERS = [
  '\u20ac', '\u0081', '\u201a', '\u0192', '\u201e', '\u2026', '\u2020', '\u2021',
  '\u02c6', '\u2030', '\u0160', '\u2039', '\u0152', '\u008d', '\u017d', '\u008f',
  '\u0090', '\u2018', '\u2019', '\u201c', '\u201d', '\u2022', '\u2013', '\u2014',
  '\u02dc', '\u2122', '\u0161', '\u203a', '\u0153', '\u009d', '\u017e', '\u0178',
];

function decodeLegacyMultipartFileName(fileName: string): string {
  if (!/(?:Ã|Â|áº|á»|â€)/u.test(fileName)) return fileName;

  const bytes: number[] = [];
  for (const character of fileName) {
    const codePoint = character.codePointAt(0);
    if (codePoint === undefined) return fileName;
    if (codePoint <= 0xff) {
      bytes.push(codePoint);
      continue;
    }

    const highCharacterIndex = WINDOWS_1252_HIGH_CHARACTERS.indexOf(character);
    if (highCharacterIndex < 0) return fileName;
    bytes.push(highCharacterIndex + 0x80);
  }

  const decoded = Buffer.from(bytes).toString('utf8');
  return decoded.includes('\uFFFD') ? fileName : decoded;
}

function serializeDuplicateMatchReasons(value: Prisma.JsonValue): string[] {
  if (Array.isArray(value)) {
    return [...new Set(value.filter((reason): reason is string => typeof reason === 'string'))];
  }
  if (value && typeof value === 'object') {
    return Object.entries(value)
      .filter(([reason, matched]) => reason === 'normalizedName' && matched === true)
      .map(() => 'NAME');
  }
  return [];
}

type ContractUploadFile = {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
};

const CONTRACT_DOCUMENT_MAX_BYTES = 25 * 1024 * 1024;
const CONTRACT_DOCUMENT_STORAGE_FILE_NAME_MAX_BYTES = 200;
const CONTRACT_DOCUMENT_MIME_TYPES: Record<string, string> = {
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
};

function normalizeContractCustomFields(fields: unknown): Prisma.InputJsonArray {
  if (fields === undefined) return [];
  if (!Array.isArray(fields) || fields.length > 20) {
    throw new BadRequestException({ code: 'CONTRACT_CUSTOM_FIELDS_INVALID' });
  }

  const normalized: Prisma.InputJsonObject[] = [];
  const names = new Set<string>();
  for (const field of fields) {
    if (!field || typeof field !== 'object' || Array.isArray(field)) {
      throw new BadRequestException({ code: 'CONTRACT_CUSTOM_FIELDS_INVALID' });
    }
    const name = typeof (field as { name?: unknown }).name === 'string'
      ? (field as { name: string }).name.trim()
      : '';
    const value = typeof (field as { value?: unknown }).value === 'string'
      ? (field as { value: string }).value.trim()
      : '';
    if (!name) continue;
    if (name.length > 100 || value.length > 2000) {
      throw new BadRequestException({ code: 'CONTRACT_CUSTOM_FIELDS_INVALID' });
    }
    const key = name.toLocaleLowerCase('vi-VN');
    if (names.has(key)) {
      throw new BadRequestException({ code: 'CONTRACT_CUSTOM_FIELD_NAME_DUPLICATE' });
    }
    names.add(key);
    normalized.push({ name, value });
  }
  return normalized;
}

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessControlService,
    private readonly audit: AuditService,
    private readonly documentStorage: ContractDocumentStorageService,
  ) { }

  async list(actor: ActorContext, query: CustomerListQueryDto) {
    this.assertStaff(actor);
    if (query.page !== undefined && query.cursor) {
      throw new BadRequestException({ code: 'CUSTOMER_PAGE_CURSOR_CONFLICT' });
    }
    const normalizedNameSearch = query.search ? normalizeCustomerName(query.search) : '';
    const where: Prisma.CustomerWhereInput = {
      deletedAt: null,
      ...(query.branchId ? { branchId: query.branchId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.search ? {
        OR: [
          { fullName: { contains: query.search.trim(), mode: 'insensitive' } },
          ...(normalizedNameSearch ? [{ normalizedName: { contains: normalizedNameSearch, mode: 'insensitive' as const } }] : []),
          ...(normalizeVietnamesePhoneSearch(query.search) ? [{ phoneNormalized: { contains: normalizeVietnamesePhoneSearch(query.search) } }] : []),
          { emailNormalized: { contains: query.search.trim().toLowerCase() } },
        ],
      } : {}),
    };
    const take = query.take ?? 50;
    const pageOffset = query.page === undefined
      ? 0
      : (query.page - 1) * (query.pageSize ?? take);
    if (!Number.isSafeInteger(pageOffset)) {
      throw new BadRequestException({ code: 'CUSTOMER_PAGE_OUT_OF_RANGE' });
    }
    const candidates = await this.prisma.customer.findMany({
      where,
      select: {
        id: true,
        createdById: true,
        branchId: true,
        createdAt: true,
        assignments: {
          where: { endedAt: null },
          orderBy: [{ assignedAt: 'desc' }, { id: 'desc' }],
          take: 1,
          select: { adviserId: true, assignedAt: true },
        },
        statusHistory: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
          select: { createdAt: true },
        },
      },
    });
    const isGlobalAdmin = Boolean(await this.prisma.userRoleGrant.findFirst({
      where: {
        userId: actor.id,
        branchId: null,
        role: { key: { in: ['ADMIN', 'OPERATOR'] } },
        user: { status: 'ACTIVE', deletedAt: null },
      },
      select: { id: true },
    }));
    const compareDates = (left: Date | null, right: Date | null) => {
      if (left === null) return right === null ? 0 : 1;
      if (right === null) return -1;
      return left.getTime() - right.getTime();
    };
    candidates.sort((left, right) => {
      const leftStatusUpdatedAt = left.statusHistory?.[0]?.createdAt ?? left.createdAt;
      const rightStatusUpdatedAt = right.statusHistory?.[0]?.createdAt ?? right.createdAt;
      return (isGlobalAdmin
        ? compareDates(rightStatusUpdatedAt, leftStatusUpdatedAt)
        : compareDates(leftStatusUpdatedAt, rightStatusUpdatedAt))
        || (isGlobalAdmin
          ? compareDates(right.assignments[0]?.assignedAt ?? null, left.assignments[0]?.assignedAt ?? null)
          : compareDates(left.assignments[0]?.assignedAt ?? null, right.assignments[0]?.assignedAt ?? null))
        || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
    });
    const cursorIndex = query.cursor ? candidates.findIndex((candidate) => candidate.id === query.cursor) : -1;
    const candidatesAfterCursor = query.cursor
      ? cursorIndex >= 0 ? candidates.slice(cursorIndex + 1) : []
      : candidates;
    const hasGlobalReadAccess = query.page !== undefined
      && await this.access.hasPermission(actor.id, 'customers.read', AccessScope.ALL);
    const assignedCustomersOnly = await this.isEmployeeCustomerReadScoped(actor);
    const selectedIds: string[] = [];
    let skipped = 0;
    for (const candidate of candidatesAfterCursor) {
      if (assignedCustomersOnly && candidate.assignments[0]?.adviserId !== actor.id) continue;
      if (!hasGlobalReadAccess && !(await this.canAccessCustomer(actor, 'customers.read', candidate))) continue;
      if (skipped < pageOffset) {
        skipped += 1;
        continue;
      }
      selectedIds.push(candidate.id);
      if (selectedIds.length >= take) break;
    }

    const include = {
      assignments: {
        where: { endedAt: null },
        orderBy: [{ assignedAt: 'desc' }, { id: 'desc' }],
        select: { adviserId: true, assignedAt: true },
      },
      _count: { select: { contracts: true } },
    } satisfies Prisma.CustomerInclude;
    const pageCustomers = selectedIds.length
      ? await this.prisma.customer.findMany({
        where: { ...where, id: { in: selectedIds } },
        include,
      })
      : [];
    const customerById = new Map(pageCustomers.map((customer) => [customer.id, customer]));
    const result = selectedIds.flatMap((id) => {
      const customer = customerById.get(id);
      return customer ? [customer] : [];
    });
    const branchNames = result.length
      ? await this.prisma.branch.findMany({
          where: { id: { in: [...new Set(result.map((customer) => customer.branchId))] } },
          select: { id: true, name: true },
        })
      : [];
    const branchNameById = new Map(branchNames.map((branch) => [branch.id, branch.name]));
    return result.map((customer) => ({
      ...this.serializeCustomer(customer, false, branchNameById.get(customer.branchId)),
      contractCount: customer._count.contracts,
    }));
  }

  async create(actor: ActorContext, dto: CreateCustomerDto, request?: ActorRequest) {
    this.assertStaff(actor);
    const branchId = dto.branchId;
    await this.assertBranchManagePermission(actor, 'customers.manage', branchId);
    const phone = normalizeVietnamesePhone(dto.phone);
    const phoneNormalized = phone;
    const emailNormalized = normalizeCustomerEmail(dto.email);
    const dateOfBirth = dto.dateOfBirth ? new Date(dto.dateOfBirth) : null;
    await this.assertBranchExists(branchId);

    try {
      return await this.prisma.$transaction(async (tx) => {
      const cccd = dto.cccd?.trim() || null;
      const duplicateMatches = await tx.customer.findMany({
        where: {
          deletedAt: null,
          OR: [
            { phoneNormalized },
            ...(cccd ? [{ cccd }] : []),
          ],
        },
        select: { phoneNormalized: true, cccd: true },
        take: 20,
      });
      const duplicateFields = [
        ...(duplicateMatches.some((match: { phoneNormalized: string }) => match.phoneNormalized === phoneNormalized) ? ['phone'] : []),
        ...(cccd && duplicateMatches.some((match: { cccd: string | null }) => match.cccd === cccd) ? ['cccd'] : []),
      ];
      if (duplicateFields.length) {
        throw new ConflictException({ code: 'CUSTOMER_DUPLICATE_IDENTITY', fields: duplicateFields });
      }
      const customer = await tx.customer.create({
        data: {
          fullName: dto.fullName.trim(), normalizedName: normalizeCustomerName(dto.fullName), phone, phoneNormalized,
          email: emailNormalized, emailNormalized, dateOfBirth, provenance: dto.provenance.trim(),
          cccd,
          address: dto.address?.trim() || null,
          placeOfOrigin: dto.placeOfOrigin?.trim() || null,
          sex: dto.sex ?? null,
          placeOfIssue: dto.placeOfIssue?.trim() || null,
          branchId, createdById: actor.id,
        },
        include: { assignments: { where: { endedAt: null } } },
      });
      await this.syncDuplicateCandidates(tx, customer);
      await this.audit.write(tx, {
        actor, action: 'customer.created', targetType: 'customer', targetId: customer.id, branchId: customer.branchId,
        afterState: { status: customer.status, provenance: customer.provenance }, requestId: requestId(request),
      });
      return this.serializeCustomer(customer, true);
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        const duplicate = await this.prisma.customer.findMany({
          where: { deletedAt: null, OR: [{ phoneNormalized }, ...(dto.cccd?.trim() ? [{ cccd: dto.cccd.trim() }] : [])] },
          select: { phoneNormalized: true, cccd: true },
          take: 20,
        });
        const fields = [
          ...(duplicate.some((match) => match.phoneNormalized === phoneNormalized) ? ['phone'] : []),
          ...(dto.cccd?.trim() && duplicate.some((match) => match.cccd === dto.cccd?.trim()) ? ['cccd'] : []),
        ];
        if (fields.length) throw new ConflictException({ code: 'CUSTOMER_DUPLICATE_IDENTITY', fields });
      }
      throw error;
    }
  }

  async detail(actor: ActorContext, customerId: string) {
    const customer = await this.customerOrThrow(customerId);
    await this.assertCustomerRead(actor, customer);
    const branch = await this.prisma.branch.findUnique({
      where: { id: customer.branchId },
      select: { name: true },
    });
    const visitedStatuses = await this.prisma.customerStatusHistory.findMany({
      where: { customerId },
      select: { fromStatus: true, toStatus: true },
    });
    return {
      ...this.serializeCustomer(customer, true, branch?.name),
      visitedStatuses: [...new Set([customer.status, ...visitedStatuses.flatMap((entry) => [entry.fromStatus, entry.toStatus])])],
    };
  }

  async softDeleteCustomer(actor: ActorContext, customerId: string, request?: ActorRequest) {
    await this.assertCustomerDeleteAdmin(actor);
    const customer = await this.customerOrThrow(customerId);
    const deletedAt = new Date();

    return this.prisma.$transaction(async (tx) => {
      const result = await tx.customer.updateMany({
        where: { id: customerId, deletedAt: null },
        data: { deletedAt },
      });
      if (result.count !== 1) throw new NotFoundException({ code: 'CUSTOMER_NOT_FOUND' });

      await this.audit.write(tx, {
        actor,
        action: 'customer.soft_deleted',
        targetType: 'customer',
        targetId: customer.id,
        branchId: customer.branchId,
        beforeState: { status: customer.status },
        afterState: { deletedAt: deletedAt.toISOString() },
        requestId: requestId(request),
      });
      return { id: customer.id, deletedAt };
    });
  }

  async customerStatusHistory(actor: ActorContext, customerId: string, cursor?: string) {
    const customer = await this.customerOrThrow(customerId);
    this.assertStaff(actor);
    await this.assertCustomerAccess(actor, 'customers.read', customer);
    const entries = await this.prisma.customerStatusHistory.findMany({
      where: { customerId },
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: 11,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        changedBy: { select: { displayName: true } },
        changedByCustomer: { select: { fullName: true } },
      },
    });
    const hasMore = entries.length > 10;
    return {
      items: entries.slice(0, 10).map((entry) => ({
        id: entry.id,
        fromStatus: entry.fromStatus,
        toStatus: entry.toStatus,
        reason: entry.reason,
        changedAt: entry.createdAt,
        changedBy: entry.changedBy?.displayName ?? entry.changedByCustomer?.fullName ?? null,
      })),
      nextCursor: hasMore ? entries[9]?.id ?? null : null,
    };
  }

  async update(actor: ActorContext, customerId: string, dto: UpdateCustomerDto, request?: ActorRequest) {
    const customer = await this.customerOrThrow(customerId);
    this.assertStaff(actor);
    await this.assertCustomerAccess(actor, 'customers.manage', customer);
    if (dto.phone !== undefined) {
      const user = await this.prisma.user.findUnique({
        where: { id: actor.id },
        select: { roleGrants: { select: { role: { select: { key: true } } } } },
      });
      if (user?.roleGrants.some(({ role }) => role.key === 'ADVISING' || role.key === 'MANAGE')) {
        throw new ForbiddenException({ code: 'CUSTOMER_PHONE_READ_ONLY_FOR_ROLE' });
      }
    }
    const nextBranchId = dto.branchId ?? customer.branchId;
    if (nextBranchId !== customer.branchId) {
      if (!(await this.access.hasPermission(actor.id, 'customers.manage', AccessScope.ALL))) {
        throw new ForbiddenException({ code: 'GLOBAL_CUSTOMER_PERMISSION_REQUIRED' });
      }
      await this.assertBranchExists(nextBranchId);
    }
    const nextFullName = dto.fullName?.trim() ?? customer.fullName;
    const nextPhone = dto.phone === undefined ? customer.phone : normalizeVietnamesePhone(dto.phone);
    const nextEmail = dto.email === undefined ? customer.email : dto.email;
    const nextDob = dto.dateOfBirth === undefined ? customer.dateOfBirth : dto.dateOfBirth ? new Date(dto.dateOfBirth) : null;
    const email = normalizeCustomerEmail(nextEmail);

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.customer.update({
        where: { id: customer.id },
        data: {
          ...(nextBranchId !== customer.branchId ? { branchId: nextBranchId } : {}),
          fullName: nextFullName, normalizedName: normalizeCustomerName(nextFullName), phone: nextPhone,
          phoneNormalized: nextPhone, email, emailNormalized: email, dateOfBirth: nextDob,
          ...(dto.cccd !== undefined ? { cccd: dto.cccd?.trim() || null } : {}),
          ...(dto.address !== undefined ? { address: dto.address?.trim() || null } : {}),
          ...(dto.placeOfOrigin !== undefined ? { placeOfOrigin: dto.placeOfOrigin?.trim() || null } : {}),
          ...(dto.sex !== undefined ? { sex: dto.sex } : {}),
          ...(dto.placeOfIssue !== undefined ? { placeOfIssue: dto.placeOfIssue?.trim() || null } : {}),
          ...(dto.provenance ? { provenance: dto.provenance.trim() } : {}),
          ...(dto.verificationStatus ? { verificationStatus: dto.verificationStatus } : {}),
        },
        include: { assignments: { where: { endedAt: null } } },
      });
      await this.syncDuplicateCandidates(tx, updated);
      await this.audit.write(tx, {
        actor, action: 'customer.updated', targetType: 'customer', targetId: updated.id, branchId: updated.branchId,
        beforeState: { ...this.customerAuditState(customer), branchId: customer.branchId },
        afterState: { ...this.customerAuditState(updated), branchId: updated.branchId }, requestId: requestId(request),
      });
      return this.serializeCustomer(updated, true);
    });
  }

  async changeStatus(actor: ActorContext, customerId: string, dto: ChangeCustomerStatusDto, request?: ActorRequest) {
    const reason = dto.reason?.trim() ?? '';
    const customer = await this.customerOrThrow(customerId);
    this.assertStaff(actor);
    await this.assertCustomerAccess(actor, 'customers.manage', customer);
    const statusChanged = customer.status !== dto.status;
    if (!statusChanged && !reason) throw new BadRequestException({ code: 'CUSTOMER_STATUS_UNCHANGED' });
    return this.prisma.$transaction(async (tx) => {
      if (!statusChanged) {
        const latestEntry = await tx.customerStatusHistory.findFirst({
          where: { customerId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        });
        const isAppendingNote = latestEntry?.toStatus === customer.status;
        const updatedReason = isAppendingNote
          ? [latestEntry.reason.trimEnd(), reason].filter(Boolean).join('\n')
          : reason;

        if (isAppendingNote && latestEntry) {
          const result = await tx.customerStatusHistory.updateMany({
            where: { id: latestEntry.id, reason: latestEntry.reason },
            data: {
              reason: updatedReason,
              createdAt: new Date(),
              changedById: actor.id,
              changedByCustomerId: null,
            },
          });
          if (result.count !== 1) {
            throw new ConflictException({ code: 'CUSTOMER_STATUS_NOTE_CONCURRENT_UPDATE' });
          }
        } else {
          await tx.customerStatusHistory.create({
            data: { customerId, fromStatus: customer.status, toStatus: customer.status, reason, changedById: actor.id },
          });
        }
        await this.audit.write(tx, {
          actor,
          action: isAppendingNote ? 'customer.status.note_updated' : 'customer.status.note_added',
          targetType: 'customer',
          targetId: customerId,
          branchId: customer.branchId,
          reason, beforeState: { status: customer.status }, afterState: { status: customer.status }, requestId: requestId(request),
        });
        return customer;
      }
      const definition = await tx.customerStatusDefinition.findUnique({ where: { code: dto.status } });
      if (!definition) throw new BadRequestException({ code: 'CUSTOMER_STATUS_NOT_FOUND' });
      if (!definition.isActive) throw new ConflictException({ code: 'CUSTOMER_STATUS_INACTIVE' });
      const workflow = await tx.customerStatusWorkflowConfig?.findUnique?.({ where: { id: 1 } });
      const transitions = typeof tx.customerStatusTransition?.findMany === 'function'
        ? await tx.customerStatusTransition.findMany()
        : [];
      if (workflow?.isEnforced || transitions.length > 0) {
        const history = await tx.customerStatusHistory.findMany({
          where: { customerId },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { fromStatus: true, toStatus: true },
        });
        const previouslyVisited = new Set<string>([customer.status]);
        for (const entry of history) {
          previouslyVisited.add(entry.fromStatus);
          previouslyVisited.add(entry.toStatus);
        }
        const currentStatusIsInWorkflow = transitions.some((item: { fromCode: string; toCode: string }) =>
          item.fromCode === customer.status || item.toCode === customer.status,
        );
        const destinationIsInWorkflow = transitions.some((item: { fromCode: string; toCode: string }) =>
          item.fromCode === dto.status || item.toCode === dto.status,
        );
        const reversePath = previouslyVisited.has(dto.status);
        const transition = transitions.find((item: { fromCode: string; toCode: string }) =>
          item.fromCode === customer.status && item.toCode === dto.status,
        );
        if (!reversePath && (currentStatusIsInWorkflow ? !transition : !destinationIsInWorkflow)) {
          throw new ConflictException({ code: 'CUSTOMER_STATUS_TRANSITION_NOT_ALLOWED' });
        }
        if (!reversePath && transition?.requiresReason && !reason) {
          throw new BadRequestException({ code: 'CUSTOMER_STATUS_TRANSITION_REASON_REQUIRED' });
        }
      }
      if (dto.status === 'CONVERTED') {
        const contractCount = await tx.loanContract.count({
          where: {
            customerId,
            status: {
              in: [
                LoanContractStatus.APPROVED,
                LoanContractStatus.AWAITING_CUSTOMER_CONFIRMATION,
                LoanContractStatus.COMPLETED,
              ],
            },
          },
        });
        if (!contractCount) throw new ConflictException({ code: 'CONVERTED_REQUIRES_CONTRACT' });
      }
      const updated = await tx.customer.update({ where: { id: customerId }, data: { status: dto.status } });
      await tx.customerStatusHistory.create({
        data: { customerId, fromStatus: customer.status, toStatus: dto.status, reason, changedById: actor.id },
      });
      await this.audit.write(tx, {
        actor, action: 'customer.status.changed', targetType: 'customer', targetId: customerId, branchId: customer.branchId,
        reason: reason || undefined, beforeState: { status: customer.status }, afterState: { status: updated.status }, requestId: requestId(request),
      });
      return updated;
    });
  }

  async listCustomerStatuses(actor: ActorContext) {
    this.assertStaff(actor);
    await this.access.assertPermission(actor.id, 'customers.read');
    const [definitions, customers, fromHistory, toHistory] = await this.prisma.$transaction([
      this.prisma.customerStatusDefinition.findMany({ orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }] }),
      this.prisma.customer.groupBy({ by: ['status'], orderBy: { status: 'asc' }, _count: { _all: true } }),
      this.prisma.customerStatusHistory.groupBy({ by: ['fromStatus'], orderBy: { fromStatus: 'asc' }, _count: { _all: true } }),
      this.prisma.customerStatusHistory.groupBy({ by: ['toStatus'], orderBy: { toStatus: 'asc' }, _count: { _all: true } }),
    ] as const);
    const readCount = (count: { _all?: number } | true | undefined) =>
      typeof count === 'object' && count !== null ? count._all ?? 0 : 0;
    const customerCounts = new Map(customers.map(({ status, _count }) => [status, readCount(_count)]));
    const historyCounts = new Map<string, number>();
    for (const { fromStatus, _count } of fromHistory) {
      historyCounts.set(fromStatus, (historyCounts.get(fromStatus) ?? 0) + readCount(_count));
    }
    for (const { toStatus, _count } of toHistory) {
      historyCounts.set(toStatus, (historyCounts.get(toStatus) ?? 0) + readCount(_count));
    }
    return definitions.map((definition) => {
      const customerCount = customerCounts.get(definition.code) ?? 0;
      const historyCount = historyCounts.get(definition.code) ?? 0;
      return { ...definition, customerCount, historyCount, usageCount: customerCount + historyCount };
    });
  }

  async listCustomerStatusWorkflow(actor: ActorContext) {
    this.assertStaff(actor);
    await this.access.assertPermission(actor.id, 'customers.read');
    const [config, transitions] = await Promise.all([
      this.prisma.customerStatusWorkflowConfig.findUnique({ where: { id: 1 } }),
      this.prisma.customerStatusTransition.findMany({ orderBy: [{ fromCode: 'asc' }, { toCode: 'asc' }] }),
    ]);
    return { isEnforced: config?.isEnforced ?? false, transitions };
  }

  async updateCustomerStatusWorkflow(
    actor: ActorContext,
    dto: UpdateCustomerStatusWorkflowDto,
    request?: ActorRequest,
  ) {
    await this.assertCustomerStatusAdmin(actor);
    if (dto.isEnforced && dto.transitions.length === 0) {
      throw new BadRequestException({ code: 'CUSTOMER_STATUS_WORKFLOW_EMPTY' });
    }
    if (dto.transitions.some(({ fromCode, toCode }) => fromCode === toCode)) {
      throw new BadRequestException({ code: 'CUSTOMER_STATUS_TRANSITION_SELF_INVALID' });
    }
    return this.prisma.$transaction(async (tx) => {
      const definitions = await tx.customerStatusDefinition.findMany({
        select: { code: true, isActive: true },
      });
      const knownCodes = new Set(definitions.map(({ code }) => code));
      const activeCodes = new Set(definitions.filter(({ isActive }) => isActive).map(({ code }) => code));
      if (dto.transitions.some(({ fromCode, toCode }) => !knownCodes.has(fromCode) || !activeCodes.has(toCode))) {
        throw new BadRequestException({ code: 'CUSTOMER_STATUS_TRANSITION_STATUS_INACTIVE' });
      }
      const previousConfig = await tx.customerStatusWorkflowConfig.findUnique({ where: { id: 1 } });
      const previousTransitions = await tx.customerStatusTransition.findMany({
        orderBy: [{ fromCode: 'asc' }, { toCode: 'asc' }],
      });
      await tx.customerStatusTransition.deleteMany({});
      if (dto.transitions.length) {
        await tx.customerStatusTransition.createMany({
          data: dto.transitions.map((transition) => ({
            fromCode: transition.fromCode,
            toCode: transition.toCode,
            requiresReason: transition.requiresReason,
          })),
        });
      }
      const config = await tx.customerStatusWorkflowConfig.upsert({
        where: { id: 1 },
        create: { id: 1, isEnforced: dto.isEnforced },
        update: { isEnforced: dto.isEnforced },
      });
      await this.audit.write(tx, {
        actor,
        action: 'customer_status.workflow.updated',
        targetType: 'customer_status_workflow',
        beforeState: { isEnforced: previousConfig?.isEnforced ?? false, transitions: previousTransitions },
        afterState: JSON.parse(JSON.stringify({ isEnforced: config.isEnforced, transitions: dto.transitions })) as Prisma.InputJsonValue,
        requestId: requestId(request),
      });
      return { isEnforced: config.isEnforced, transitions: dto.transitions };
    });
  }

  async createCustomerStatus(actor: ActorContext, dto: CreateCustomerStatusDto, request?: ActorRequest) {
    await this.assertCustomerStatusAdmin(actor);
    const name = dto.name.trim();
    if (name.length < 2) throw new BadRequestException({ code: 'CUSTOMER_STATUS_NAME_INVALID' });
    return this.prisma.$transaction(async (tx) => {
      const duplicateName = await tx.customerStatusDefinition.findFirst({
        where: { name: { equals: name, mode: 'insensitive' } },
        select: { code: true },
      });
      if (duplicateName) throw new ConflictException({ code: 'CUSTOMER_STATUS_NAME_EXISTS' });

      const baseCode = this.customerStatusCodeBase(name);
      let code = baseCode;
      let suffix = 2;
      while (await tx.customerStatusDefinition.findUnique({ where: { code }, select: { code: true } })) {
        const ending = `_${suffix}`;
        code = `${baseCode.slice(0, 64 - ending.length)}${ending}`;
        suffix += 1;
      }

      const lastDefinition = await tx.customerStatusDefinition.findFirst({
        orderBy: { sortOrder: 'desc' },
        select: { sortOrder: true },
      });
      const created = await tx.customerStatusDefinition.create({
        data: {
          code,
          name,
          color: dto.color ?? 'gray',
          sortOrder: (lastDefinition?.sortOrder ?? -1) + 1,
          isActive: dto.isActive ?? true,
        },
      });
      await this.audit.write(tx, {
        actor,
        action: 'customer_status.created',
        targetType: 'customer_status',
        targetId: created.code,
        afterState: { code: created.code, name: created.name, color: created.color, isActive: created.isActive },
        requestId: requestId(request),
      });
      return created;
    });
  }

  async updateCustomerStatus(
    actor: ActorContext,
    code: string,
    dto: UpdateCustomerStatusDto,
    request?: ActorRequest,
  ) {
    await this.assertCustomerStatusAdmin(actor);
    if (dto.name === undefined && dto.color === undefined && dto.isActive === undefined) {
      throw new BadRequestException({ code: 'CUSTOMER_STATUS_UPDATE_EMPTY' });
    }
    if (code === 'ASSIGNED' && dto.name !== undefined) {
      throw new ConflictException({ code: 'CUSTOMER_STATUS_REQUIRED' });
    }
    if (['CONVERTED', 'ASSIGNED'].includes(code) && dto.isActive === false) {
      throw new ConflictException({ code: 'CUSTOMER_STATUS_REQUIRED' });
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.customerStatusDefinition.findUnique({ where: { code } });
      if (!existing) throw new NotFoundException({ code: 'CUSTOMER_STATUS_NOT_FOUND' });
      if (existing.isSystem && dto.isActive === false) {
        throw new ConflictException({ code: 'CUSTOMER_STATUS_REQUIRED' });
      }
      const name = dto.name?.trim();
      if (dto.name !== undefined && (!name || name.length < 2)) {
        throw new BadRequestException({ code: 'CUSTOMER_STATUS_NAME_INVALID' });
      }
      if (name && name.toLocaleLowerCase('vi') !== existing.name.toLocaleLowerCase('vi')) {
        const duplicateName = await tx.customerStatusDefinition.findFirst({
          where: { code: { not: code }, name: { equals: name, mode: 'insensitive' } },
          select: { code: true },
        });
        if (duplicateName) throw new ConflictException({ code: 'CUSTOMER_STATUS_NAME_EXISTS' });
      }
      const joiningWorkflow = dto.isActive === true && !existing.isActive;
      const lastDefinition = joiningWorkflow
        ? await tx.customerStatusDefinition.findFirst({
          orderBy: { sortOrder: 'desc' },
          select: { sortOrder: true },
        })
        : null;
      const updated = await tx.customerStatusDefinition.update({
        where: { code },
        data: {
          ...(name ? { name } : {}),
          ...(dto.color !== undefined ? { color: dto.color } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(joiningWorkflow ? { sortOrder: (lastDefinition?.sortOrder ?? -1) + 1 } : {}),
        },
      });
      await this.audit.write(tx, {
        actor,
        action: 'customer_status.updated',
        targetType: 'customer_status',
        targetId: code,
        beforeState: { name: existing.name, color: existing.color, isActive: existing.isActive },
        afterState: { name: updated.name, color: updated.color, isActive: updated.isActive },
        requestId: requestId(request),
      });
      return updated;
    });
  }

  async reorderCustomerStatuses(actor: ActorContext, dto: ReorderCustomerStatusesDto, request?: ActorRequest) {
    await this.assertCustomerStatusAdmin(actor);
    return this.prisma.$transaction(async (tx) => {
      const definitions = await tx.customerStatusDefinition.findMany({
        select: { code: true, sortOrder: true },
        orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
      });
      const currentCodes = new Set(definitions.map(({ code }) => code));
      if (dto.codes.length !== currentCodes.size || dto.codes.some((code) => !currentCodes.has(code))) {
        throw new BadRequestException({ code: 'CUSTOMER_STATUS_ORDER_MISMATCH' });
      }
      await Promise.all(dto.codes.map((code, index) => tx.customerStatusDefinition.update({
        where: { code },
        data: { sortOrder: index },
      })));
      const ordered = await tx.customerStatusDefinition.findMany({
        orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
      });
      await this.audit.write(tx, {
        actor,
        action: 'customer_status.reordered',
        targetType: 'customer_status_workflow',
        beforeState: definitions.map(({ code }) => code),
        afterState: dto.codes,
        requestId: requestId(request),
      });
      return ordered;
    });
  }

  async deleteCustomerStatus(actor: ActorContext, code: string, request?: ActorRequest) {
    await this.assertCustomerStatusAdmin(actor);
    if (['CONVERTED', 'ASSIGNED'].includes(code)) throw new ConflictException({ code: 'CUSTOMER_STATUS_REQUIRED' });
    return this.prisma.$transaction(async (tx) => {
      const definition = await tx.customerStatusDefinition.findUnique({ where: { code } });
      if (!definition) throw new NotFoundException({ code: 'CUSTOMER_STATUS_NOT_FOUND' });
      if (definition.isSystem) throw new ConflictException({ code: 'CUSTOMER_STATUS_REQUIRED' });
      const [customerCount, historyCount] = await Promise.all([
        tx.customer.count({ where: { status: code, deletedAt: null } }),
        tx.customerStatusHistory.count({ where: { OR: [{ fromStatus: code }, { toStatus: code }] } }),
      ]);
      if (customerCount || historyCount) {
        throw new ConflictException({
          code: 'CUSTOMER_STATUS_IN_USE',
          customerCount,
          historyCount,
        });
      }
      await tx.customerStatusDefinition.delete({ where: { code } });
      await this.audit.write(tx, {
        actor,
        action: 'customer_status.deleted',
        targetType: 'customer_status',
        targetId: code,
        beforeState: { name: definition.name, isActive: definition.isActive },
        requestId: requestId(request),
      });
      return { code };
    });
  }

  async assign(actor: ActorContext, customerId: string, dto: AssignCustomerDto, request?: ActorRequest) {
    const customer = await this.customerOrThrow(customerId);
    this.assertStaff(actor);
    await this.assertCustomerAccess(actor, 'customers.assign', customer);
    await this.assertActiveAdviser(dto.adviserId, [customer.branchId], actor.id);
    const reason = dto.reason?.trim();
    return this.prisma.$transaction(async (tx) => {
      await tx.customerAssignment.updateMany({ where: { customerId, endedAt: null }, data: { endedAt: new Date() } });
      const assignment = await tx.customerAssignment.create({
        data: { customerId, adviserId: dto.adviserId, branchId: customer.branchId, assignedById: actor.id, isPrimary: true },
      });
      await this.audit.write(tx, {
        actor, action: 'customer.assigned', targetType: 'customer', targetId: customerId, branchId: customer.branchId,
        reason: reason || undefined, afterState: { adviserId: dto.adviserId, assignmentId: assignment.id }, requestId: requestId(request),
      });
      await this.setAssignedCustomerStatus(tx, actor, customer, request);
      return assignment;
    });
  }

  async bulkAssign(actor: ActorContext, dto: BulkAssignCustomersDto, request?: ActorRequest) {
    this.assertStaff(actor);
    const customers = await Promise.all(dto.customerIds.map((id) => this.customerOrThrow(id)));
    for (const customer of customers) {
      await this.assertCustomerAccess(actor, 'customers.assign', customer);
    }
    await this.assertActiveAdviser(dto.adviserId, customers.map(({ branchId }) => branchId), actor.id);
    const reason = dto.reason?.trim();

    return this.prisma.$transaction(async (tx) => {
      const currentCustomers = await tx.customer.findMany({
        where: { id: { in: dto.customerIds }, deletedAt: null },
        include: { assignments: { where: { endedAt: null }, select: { adviserId: true } } },
      });
      if (currentCustomers.length !== dto.customerIds.length) {
        throw new NotFoundException({ code: 'CUSTOMER_NOT_FOUND' });
      }

      const results: Array<{ customerId: string; assignmentId: string | null; changed: boolean }> = [];
      for (const customer of currentCustomers) {
        const current = customer.assignments[0];
        if (current?.adviserId === dto.adviserId) {
          await this.setAssignedCustomerStatus(tx, actor, customer, request);
          results.push({ customerId: customer.id, assignmentId: null, changed: false });
          continue;
        }
        await tx.customerAssignment.updateMany({
          where: { customerId: customer.id, endedAt: null },
          data: { endedAt: new Date() },
        });
        const assignment = await tx.customerAssignment.create({
          data: {
            customerId: customer.id,
            adviserId: dto.adviserId,
            branchId: customer.branchId,
            assignedById: actor.id,
            isPrimary: true,
          },
        });
        await this.audit.write(tx, {
          actor,
          action: 'customer.assigned',
          targetType: 'customer',
          targetId: customer.id,
          branchId: customer.branchId,
          reason: reason || undefined,
          afterState: { adviserId: dto.adviserId, assignmentId: assignment.id, bulk: true },
          requestId: requestId(request),
        });
        await this.setAssignedCustomerStatus(tx, actor, customer, request);
        results.push({ customerId: customer.id, assignmentId: assignment.id, changed: true });
      }
      return {
        adviserId: dto.adviserId,
        requestedCount: dto.customerIds.length,
        assignedCount: results.filter(({ changed }) => changed).length,
        unchangedCount: results.filter(({ changed }) => !changed).length,
        items: results,
      };
    });
  }

  async assignments(actor: ActorContext, customerId: string) {
    this.assertStaff(actor);
    const customer = await this.customerOrThrow(customerId);
    await this.assertCustomerRead(actor, customer);
    return this.prisma.customerAssignment.findMany({
      where: { customerId }, orderBy: { assignedAt: 'desc' },
      include: { adviser: { select: { id: true, username: true, displayName: true } }, assignedBy: { select: { id: true, username: true, displayName: true } } },
    });
  }

  async duplicateCandidates(actor: ActorContext, customerId: string) {
    const customer = await this.customerOrThrow(customerId);
    this.assertStaff(actor);
    await this.assertCustomerAccess(actor, 'customers.read', customer);
    const candidates = await this.prisma.duplicateCandidate.findMany({
      where: { customerId, isCurrent: true, candidateCustomer: { deletedAt: null } }, orderBy: { updatedAt: 'desc' },
      include: { candidateCustomer: { select: { id: true, fullName: true, phone: true, email: true, dateOfBirth: true, branchId: true } } },
    });
    return candidates.map((candidate) => ({
      ...candidate,
      matchReasons: serializeDuplicateMatchReasons(candidate.matchReasons),
    }));
  }

  async resolveDuplicate(actor: ActorContext, customerId: string, candidateId: string, dto: ResolveDuplicateDto, request?: ActorRequest) {
    if (dto.status === DuplicateReviewStatus.OPEN) throw new BadRequestException({ code: 'INVALID_DUPLICATE_RESOLUTION' });
    const customer = await this.customerOrThrow(customerId);
    this.assertStaff(actor);
    await this.assertCustomerAccess(actor, 'customers.duplicates.review', customer);
    const candidate = await this.prisma.duplicateCandidate.findFirst({
      where: { id: candidateId, customerId, candidateCustomer: { deletedAt: null } },
      include: { candidateCustomer: true },
    });
    if (!candidate) throw new NotFoundException({ code: 'DUPLICATE_CANDIDATE_NOT_FOUND' });
    await this.assertCustomerAccess(actor, 'customers.duplicates.review', { ...candidate.candidateCustomer, assignments: [] });
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.duplicateCandidate.update({
        where: { id: candidate.id },
        data: { status: dto.status, reviewedById: actor.id, reviewedAt: new Date(), resolutionReason: dto.reason.trim() },
      });
      await tx.duplicateCandidate.updateMany({
        where: { customerId: candidate.candidateCustomerId, candidateCustomerId: customer.id },
        data: { status: dto.status, reviewedById: actor.id, reviewedAt: updated.reviewedAt, resolutionReason: dto.reason.trim() },
      });
      await this.audit.write(tx, {
        actor, action: 'customer.duplicate.resolved', targetType: 'duplicate_candidate', targetId: candidate.id, branchId: customer.branchId,
        reason: dto.reason.trim(), beforeState: { status: candidate.status }, afterState: { status: updated.status, candidateCustomerId: candidate.candidateCustomerId }, requestId: requestId(request),
      });
      return updated;
    });
  }

  async listLoanRequests(actor: ActorContext, query: LoanRequestListQueryDto) {
    this.assertStaff(actor);
    if (!query.customerId) {
      await this.access.assertPermission(actor.id, 'loan-requests.read');
    }
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;
    const offset = (page - 1) * pageSize;
    if (!Number.isSafeInteger(offset)) throw new BadRequestException({ code: 'LOAN_REQUEST_PAGE_OUT_OF_RANGE' });

    const search = query.search?.trim();
    const normalizedPhoneSearch = search ? normalizeVietnamesePhoneSearch(search) : '';
    const where: Prisma.LoanRequestWhereInput = {
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.source ? { source: query.source } : {}),
      ...(search ? {
        OR: [
          { topic: { contains: search, mode: 'insensitive' } },
          { customer: { is: { fullName: { contains: search, mode: 'insensitive' } } } },
          ...(normalizedPhoneSearch ? [
            { customer: { is: { phoneNormalized: { contains: normalizedPhoneSearch } } } },
          ] : []),
        ],
      } : {}),
    };
    const orderBy: Prisma.LoanRequestOrderByWithRelationInput[] = [
      { createdAt: 'desc' },
      { id: 'desc' },
    ];
    const include = {
      customer: {
        select: {
          id: true,
          fullName: true,
          phone: true,
          createdById: true,
          branchId: true,
          assignments: { where: { endedAt: null }, select: { adviserId: true } },
        },
      },
      product: { select: { name: true } },
    } satisfies Prisma.LoanRequestInclude;
    const hasGlobalRead = await this.access.hasPermission(actor.id, 'loan-requests.read', AccessScope.ALL);
    const hasManagePermission = await this.access.hasPermission(actor.id, 'loan-requests.manage');
    const hasManagedBranches = hasManagePermission && await this.access.hasManagedBranches(actor.id);
    const hasGlobalManage = hasManagePermission
      && await this.access.hasPermission(actor.id, 'loan-requests.manage', AccessScope.ALL);
    const items = [];
    let total = 0;
    const manageAccessByCustomer = new Map<string, Promise<boolean>>();
    const branchManagerById = new Map<string, Promise<boolean>>();
    const canManageStatus = (customer: CustomerAccessRecord | null, branchId: string) => {
      const resourceKey = customer?.id ?? `branch:${branchId}`;
      let access = manageAccessByCustomer.get(resourceKey);
      if (!access) {
        access = (async () => {
          if (!hasManagePermission) return false;
          if (hasGlobalManage) return true;
          if (!customer) return this.access.hasPermission(actor.id, 'loan-requests.manage', AccessScope.BRANCH, branchId);
          if (hasManagedBranches) {
            let isBranchManager = branchManagerById.get(customer.branchId);
            if (!isBranchManager) {
              isBranchManager = this.access.isBranchManager(actor.id, customer.branchId);
              branchManagerById.set(customer.branchId, isBranchManager);
            }
            if (!(await isBranchManager)) return false;
          }
          return this.canAccessCustomer(actor, 'loan-requests.manage', customer);
        })();
        manageAccessByCustomer.set(resourceKey, access);
      }
      return access;
    };

    if (hasGlobalRead) {
      const [count, rows] = await Promise.all([
        this.prisma.loanRequest.count({ where }),
        this.prisma.loanRequest.findMany({ where, orderBy, skip: offset, take: pageSize, include }),
      ]);
      total = count;
      for (const row of rows) {
        items.push({
          ...this.serializeLoanRequest(row),
          customerName: row.customer?.fullName ?? null,
          customerPhone: row.customer?.phone ?? null,
          productName: row.product?.name ?? null,
          canManageStatus: await canManageStatus(row.customer, row.branchId),
        });
      }
    } else {
      const accessibleCustomers = new Map<string, boolean>();
      let cursor: string | undefined;
      const pageEnd = offset + pageSize;
      while (true) {
        const rows = await this.prisma.loanRequest.findMany({
          where,
          orderBy,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
          take: 100,
          include,
        });
        if (rows.length === 0) break;

        for (const row of rows) {
          const resourceKey = row.customerId ?? `branch:${row.branchId}`;
          let canRead = accessibleCustomers.get(resourceKey);
          if (canRead === undefined) {
            canRead = row.customer
              ? await this.canReadLoanRequest(actor, row.customer)
              : await this.access.hasPermission(actor.id, 'loan-requests.read', AccessScope.BRANCH, row.branchId);
            accessibleCustomers.set(resourceKey, canRead);
          }
          if (!canRead) continue;

          if (total >= offset && total < pageEnd) {
            items.push({
              ...this.serializeLoanRequest(row),
              customerName: row.customer?.fullName ?? null,
              customerPhone: row.customer?.phone ?? null,
              productName: row.product?.name ?? null,
              canManageStatus: await canManageStatus(row.customer, row.branchId),
            });
          }
          total += 1;
        }

        cursor = rows[rows.length - 1].id;
        if (rows.length < 100) break;
      }
    }

    return { items, page, pageSize, total };
  }

  async listLoanProducts(actor: ActorContext, query: LoanProductListQueryDto) {
    this.assertStaff(actor);
    const canManageProducts = await this.access.hasPermission(actor.id, 'loan-products.manage');
    if (query.branchId) {
      await this.access.assertPermission(actor.id, 'loan-products.read', undefined, query.branchId);
    }
    const products = await this.prisma.loanProduct.findMany({
      where: {
        deletedAt: null,
        ...(query.branchId ? { OR: [{ branchId: query.branchId }, { branchId: null }] } : {}),
        ...(!canManageProducts
          ? { status: LoanProductStatus.ACTIVE }
          : query.status ? { status: query.status } : {}),
      },
      include: { branch: { select: { id: true, code: true, name: true } } },
      orderBy: [{ name: 'asc' }, { code: 'asc' }],
    });
    const visible = [];
    for (const product of products) {
      if (await this.canReadLoanProduct(actor, product)) visible.push(this.serializeLoanProduct(product));
    }
    return visible;
  }

  async loanProductDetail(actor: ActorContext, productId: string) {
    this.assertStaff(actor);
    const product = await this.loanProductOrThrow(productId);
    await this.assertLoanProductAccess(actor, 'loan-products.read', product);
    return this.serializeLoanProduct(product);
  }

  async createLoanProduct(actor: ActorContext, dto: CreateLoanProductDto, request?: ActorRequest) {
    this.assertStaff(actor);
    const branchId = dto.branchId ?? null;
    if (branchId) {
      await this.assertBranchManagePermission(actor, 'loan-products.manage', branchId);
      await this.assertBranchExists(branchId);
    } else {
      await this.access.assertPermission(actor.id, 'loan-products.manage', AccessScope.ALL);
    }
    const minAmount = dto.minAmount ? new Prisma.Decimal(dto.minAmount) : null;
    const maxAmount = dto.maxAmount ? new Prisma.Decimal(dto.maxAmount) : null;
    if (
      minAmount?.isZero()
      || maxAmount?.isZero()
      || (minAmount && maxAmount && minAmount.greaterThan(maxAmount))
      || dto.minTermMonths > dto.maxTermMonths
    ) {
      throw new BadRequestException({ code: 'LOAN_PRODUCT_INVALID_LIMITS' });
    }
    try {
      const product = await this.prisma.$transaction(async (tx) => {
        const created = await tx.loanProduct.create({
          data: {
            branchId,
            code: dto.code?.trim() || `LP-${randomUUID().toUpperCase()}`,
            name: dto.name.trim(),
            loanType: dto.loanType.trim(),
            source: dto.source.trim(),
            description: dto.description?.trim(),
            sourceUrl: dto.sourceUrl?.trim(),
            thumbnailUrl: dto.thumbnailUrl?.trim(),
            minTermMonths: dto.minTermMonths,
            maxTermMonths: dto.maxTermMonths,
            minAmount,
            maxAmount,
            annualInterestRate: new Prisma.Decimal(dto.annualInterestRate),
            createdById: actor.id,
          },
          include: { branch: { select: { id: true, code: true, name: true } } },
        });
        validateLoanFormula(defaultLoanInterestFormula, []);
        validateLoanFormula(defaultLoanMonthlyPaymentFormula, []);
        await tx.loanProductFormulaVersion.create({
          data: {
            productId: created.id,
            version: 1,
            interestFormula: defaultLoanInterestFormula,
            monthlyPaymentFormula: defaultLoanMonthlyPaymentFormula,
            variables: [],
            createdById: actor.id,
          },
        });
        const productWithFormula = await tx.loanProduct.update({
          where: { id: created.id },
          data: { currentFormulaVersion: 1 },
          include: { branch: { select: { id: true, code: true, name: true } } },
        });
        await this.audit.write(tx, {
          actor,
          action: 'loan_product.created',
          targetType: 'loan_product',
          targetId: created.id,
          branchId,
          afterState: { code: created.code, name: created.name, status: created.status, formulaVersion: 1 },
          requestId: requestId(request),
        });
        return productWithFormula;
      });
      return this.serializeLoanProduct(product);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({ code: 'LOAN_PRODUCT_CODE_EXISTS' });
      }
      throw error;
    }
  }

  async updateLoanProduct(actor: ActorContext, productId: string, dto: UpdateLoanProductDto, request?: ActorRequest) {
    this.assertStaff(actor);
    const product = await this.loanProductOrThrow(productId);
    await this.assertLoanProductAccess(actor, 'loan-products.manage', product, true);
    const canManageGlobally = await this.access.hasPermission(actor.id, 'loan-products.manage', AccessScope.ALL);
    if (product.status === LoanProductStatus.ACTIVE && !canManageGlobally) {
      throw new ConflictException({ code: 'ACTIVE_LOAN_PRODUCT_IMMUTABLE' });
    }
    if (dto.branchId !== undefined) {
      if (!canManageGlobally) throw new ForbiddenException({ code: 'LOAN_PRODUCT_BRANCH_CHANGE_ADMIN_ONLY' });
      if (dto.branchId) await this.assertBranchExists(dto.branchId);
    }
    if (!Object.values(dto).some((value) => value !== undefined)) {
      throw new BadRequestException({ code: 'LOAN_PRODUCT_UPDATE_EMPTY' });
    }
    const minAmount = dto.minAmount === undefined
      ? product.minAmount
      : dto.minAmount === null ? null : new Prisma.Decimal(dto.minAmount);
    const maxAmount = dto.maxAmount === undefined
      ? product.maxAmount
      : dto.maxAmount === null ? null : new Prisma.Decimal(dto.maxAmount);
    const minTermMonths = dto.minTermMonths ?? product.minTermMonths;
    const maxTermMonths = dto.maxTermMonths ?? product.maxTermMonths;
    if (
      minAmount?.isZero()
      || maxAmount?.isZero()
      || (minAmount && maxAmount && minAmount.greaterThan(maxAmount))
      || minTermMonths > maxTermMonths
    ) {
      throw new BadRequestException({ code: 'LOAN_PRODUCT_INVALID_LIMITS' });
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.loanProduct.update({
        where: { id: product.id },
        data: {
          ...(dto.branchId !== undefined ? { branchId: dto.branchId } : {}),
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.loanType !== undefined ? { loanType: dto.loanType.trim() } : {}),
          ...(dto.source !== undefined ? { source: dto.source.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description?.trim() ?? null } : {}),
          ...(dto.sourceUrl !== undefined ? { sourceUrl: dto.sourceUrl?.trim() ?? null } : {}),
          ...(dto.thumbnailUrl !== undefined ? { thumbnailUrl: dto.thumbnailUrl?.trim() ?? null } : {}),
          minTermMonths,
          maxTermMonths,
          minAmount,
          maxAmount,
          ...(dto.annualInterestRate !== undefined ? { annualInterestRate: new Prisma.Decimal(dto.annualInterestRate) } : {}),
        },
        include: { branch: { select: { id: true, code: true, name: true } } },
      });
      await this.audit.write(tx, {
        actor,
        action: 'loan_product.updated',
        targetType: 'loan_product',
        targetId: row.id,
        branchId: row.branchId,
        beforeState: { name: product.name, minAmount: product.minAmount?.toFixed(2) ?? null, maxAmount: product.maxAmount?.toFixed(2) ?? null, status: product.status },
        afterState: { name: row.name, minAmount: row.minAmount?.toFixed(2) ?? null, maxAmount: row.maxAmount?.toFixed(2) ?? null, status: row.status },
        requestId: requestId(request),
      });
      return row;
    });
    return this.serializeLoanProduct(updated);
  }

  async deleteLoanProduct(actor: ActorContext, productId: string, request?: ActorRequest) {
    this.assertStaff(actor);
    const canManageGlobally = await this.access.hasPermission(actor.id, 'loan-products.manage', AccessScope.ALL);
    if (!canManageGlobally) throw new ForbiddenException({ code: 'LOAN_PRODUCT_DELETE_ADMIN_ONLY' });

    const product = await this.loanProductOrThrow(productId);
    await this.assertLoanProductAccess(actor, 'loan-products.manage', product, true);
    const deletedAt = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.loanProduct.updateMany({
        where: { id: product.id, deletedAt: null },
        data: { deletedAt, status: LoanProductStatus.INACTIVE },
      });
      if (updated.count !== 1) throw new NotFoundException({ code: 'LOAN_PRODUCT_NOT_FOUND' });
      await this.audit.write(tx, {
        actor,
        action: 'loan_product.deleted',
        targetType: 'loan_product',
        targetId: product.id,
        branchId: product.branchId,
        beforeState: { name: product.name, status: product.status },
        afterState: { status: LoanProductStatus.INACTIVE, deletedAt: deletedAt.toISOString() },
        requestId: requestId(request),
      });
      return updated;
    });
    return { id: productId, deletedAt, status: LoanProductStatus.INACTIVE };
  }

  async setLoanProductStatus(actor: ActorContext, productId: string, dto: SetLoanProductStatusDto, request?: ActorRequest) {
    this.assertStaff(actor);
    const product = await this.loanProductOrThrow(productId);
    await this.assertLoanProductAccess(actor, 'loan-products.publish', product, true);
    if (product.status === dto.status) return this.serializeLoanProduct(product);
    const allowedTransition = product.status === LoanProductStatus.DRAFT
      ? dto.status === LoanProductStatus.ACTIVE || dto.status === LoanProductStatus.INACTIVE
      : (product.status === LoanProductStatus.ACTIVE && dto.status === LoanProductStatus.INACTIVE)
      || (product.status === LoanProductStatus.INACTIVE && dto.status === LoanProductStatus.ACTIVE);
    if (!allowedTransition) throw new ConflictException({ code: 'LOAN_PRODUCT_STATUS_TRANSITION_INVALID' });
    if (dto.status === LoanProductStatus.ACTIVE) {
      if (!product.currentFormulaVersion) throw new ConflictException({ code: 'LOAN_PRODUCT_FORMULA_REQUIRED' });
      if (product.branchId) await this.assertBranchExists(product.branchId);
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.loanProduct.update({ where: { id: product.id }, data: { status: dto.status }, include: { branch: { select: { id: true, code: true, name: true } } } });
      await this.audit.write(tx, {
        actor,
        action: 'loan_product.status.changed',
        targetType: 'loan_product',
        targetId: row.id,
        branchId: row.branchId,
        beforeState: { status: product.status },
        afterState: { status: row.status },
        requestId: requestId(request),
      });
      return row;
    });
    return this.serializeLoanProduct(updated);
  }

  async getLoanProductFormula(actor: ActorContext, productId: string) {
    this.assertStaff(actor);
    await this.access.assertPermission(actor.id, 'loan-products.formula.manage', AccessScope.ALL);
    const product = await this.loanProductOrThrow(productId);
    if (!product.currentFormulaVersion) return null;
    return this.prisma.loanProductFormulaVersion.findUnique({
      where: { productId_version: { productId, version: product.currentFormulaVersion } },
    });
  }

  async getLoanProductFormulaHistory(actor: ActorContext, productId: string, beforeVersion?: number) {
    this.assertStaff(actor);
    await this.access.assertPermission(actor.id, 'loan-products.formula.manage', AccessScope.ALL);
    await this.loanProductOrThrow(productId);
    const pageSize = 10;
    const versions = await this.prisma.loanProductFormulaVersion.findMany({
      where: {
        productId,
        ...(beforeVersion === undefined ? {} : { version: { lt: beforeVersion } }),
      },
      orderBy: { version: 'desc' },
      take: pageSize + 1,
      select: {
        version: true,
        interestFormula: true,
        monthlyPaymentFormula: true,
        variables: true,
        createdAt: true,
        createdBy: { select: { displayName: true, username: true } },
      },
    });
    const items = versions.slice(0, pageSize);
    return {
      items,
      nextBeforeVersion: versions.length > pageSize ? items[items.length - 1].version : null,
    };
  }

  async getLoanProductFormulaInputs(actor: ActorContext, productId: string) {
    this.assertStaff(actor);
    const product = await this.loanProductOrThrow(productId);
    await this.assertLoanProductAccess(actor, 'loan-products.read', product);
    if (product.status !== LoanProductStatus.ACTIVE) throw new ConflictException({ code: 'LOAN_PRODUCT_NOT_ACTIVE' });
    if (!product.currentFormulaVersion) throw new ConflictException({ code: 'LOAN_PRODUCT_FORMULA_REQUIRED' });
    const formula = await this.prisma.loanProductFormulaVersion.findUnique({
      where: { productId_version: { productId: product.id, version: product.currentFormulaVersion } },
      select: { version: true, variables: true },
    });
    if (!formula) throw new ConflictException({ code: 'LOAN_PRODUCT_FORMULA_REQUIRED' });
    return { version: formula.version, variables: formula.variables };
  }

  async setLoanProductFormula(actor: ActorContext, productId: string, dto: SetLoanProductFormulaDto, request?: ActorRequest) {
    this.assertStaff(actor);
    await this.access.assertPermission(actor.id, 'loan-products.formula.manage', AccessScope.ALL);
    const product = await this.loanProductOrThrow(productId);
    const variables = validateLoanFormulaVariables(dto.variables);
    validateLoanFormula(dto.interestFormula, variables);
    validateLoanFormula(dto.monthlyPaymentFormula, variables);
    return this.prisma.$transaction(async (tx) => {
      const version = product.currentFormulaVersion + 1;
      const claimed = await tx.loanProduct.updateMany({
        where: { id: product.id, currentFormulaVersion: product.currentFormulaVersion },
        data: { currentFormulaVersion: { increment: 1 } },
      });
      if (claimed.count !== 1) throw new ConflictException({ code: 'LOAN_PRODUCT_FORMULA_VERSION_CHANGED' });
      const formula = await tx.loanProductFormulaVersion.create({
        data: {
          productId: product.id,
          version,
          interestFormula: dto.interestFormula.trim(),
          monthlyPaymentFormula: dto.monthlyPaymentFormula.trim(),
          variables,
          createdById: actor.id,
        },
      });
      await this.audit.write(tx, {
        actor,
        action: 'loan_product.formula.version.created',
        targetType: 'loan_product',
        targetId: product.id,
        branchId: product.branchId,
        afterState: { version, variableCount: variables.length },
        requestId: requestId(request),
      });
      return formula;
    });
  }

  async calculateLoanProduct(actor: ActorContext, productId: string, dto: CalculateLoanProductDto) {
    this.assertStaff(actor);
    const product = await this.loanProductOrThrow(productId);
    if (product.status !== LoanProductStatus.ACTIVE) throw new ConflictException({ code: 'LOAN_PRODUCT_NOT_ACTIVE' });
    await this.access.assertPermission(actor.id, 'loan-contracts.manage', undefined, product.branchId ?? undefined);
    await this.assertLoanProductAccess(actor, 'loan-products.read', product);
    const principal = new Prisma.Decimal(dto.principal);
    if (
      (product.minAmount !== null && principal.lessThan(product.minAmount))
      || (product.maxAmount !== null && principal.greaterThan(product.maxAmount))
      || dto.termMonths < product.minTermMonths
      || dto.termMonths > product.maxTermMonths
    ) {
      throw new BadRequestException({ code: 'LOAN_PRODUCT_LIMITS_NOT_MET' });
    }
    const formula = await this.prisma.loanProductFormulaVersion.findUnique({
      where: { productId_version: { productId: product.id, version: product.currentFormulaVersion } },
    });
    if (!formula) throw new ConflictException({ code: 'LOAN_PRODUCT_FORMULA_REQUIRED' });
    const variables = validateLoanFormulaVariables(formula.variables);
    const normalized = normalizeLoanFormulaInputs(variables, dto.formulaInputs, {
      principal: principal.toFixed(2),
      annualRatePercent: product.annualInterestRate.toString(),
      termMonths: dto.termMonths,
    });
    const interest = evaluateLoanFormula(formula.interestFormula, normalized.values)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const monthlyPayment = evaluateLoanFormula(formula.monthlyPaymentFormula, normalized.values)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    if (interest.isNegative() || monthlyPayment.isNegative()) {
      throw new BadRequestException({ code: 'LOAN_FORMULA_NEGATIVE_RESULT' });
    }
    return {
      productId: product.id,
      formulaVersion: formula.version,
      inputs: normalized.snapshot,
      outputs: {
        interestAmount: interest.toFixed(2),
        monthlyPayment: monthlyPayment.toFixed(2),
        totalRepayment: principal.plus(interest).toFixed(2),
      },
    };
  }

  async createLoanRequest(actor: ActorContext, dto: CreateLoanRequestDto, request?: ActorRequest) {
    this.assertStaff(actor);
    const customer = dto.customerId ? await this.customerOrThrow(dto.customerId) : null;
    const branchId = customer?.branchId ?? dto.branchId;
    if (!branchId) throw new BadRequestException({ code: 'LOAN_REQUEST_BRANCH_REQUIRED' });
    if (customer) await this.assertCustomerAccess(actor, 'loan-requests.manage', customer);
    else await this.access.assertPermission(actor.id, 'loan-requests.manage', undefined, branchId);
    const product = dto.productId ? await this.loanProductOrThrow(dto.productId) : null;
    if (product) {
      await this.assertLoanProductAccess(actor, 'loan-products.read', product);
      if (product.status !== LoanProductStatus.ACTIVE) throw new ConflictException({ code: 'LOAN_PRODUCT_NOT_ACTIVE' });
      if (product.branchId && product.branchId !== branchId) throw new NotFoundException({ code: 'LOAN_PRODUCT_NOT_FOUND' });
      if (dto.requestedAmount === undefined || dto.requestedTermMonths === undefined) {
        throw new BadRequestException({ code: 'LOAN_PRODUCT_REQUEST_INPUT_REQUIRED' });
      }
      const requestedAmount = new Prisma.Decimal(dto.requestedAmount);
      if (
        (product.minAmount !== null && requestedAmount.lessThan(product.minAmount))
        || (product.maxAmount !== null && requestedAmount.greaterThan(product.maxAmount))
        || dto.requestedTermMonths < product.minTermMonths
        || dto.requestedTermMonths > product.maxTermMonths
      ) throw new BadRequestException({ code: 'LOAN_PRODUCT_LIMITS_NOT_MET' });
    } else if (!dto.topic?.trim()) {
      throw new BadRequestException({ code: 'LOAN_REQUEST_TOPIC_REQUIRED' });
    }
    return this.prisma.$transaction(async (tx) => {
      const loanRequest = await tx.loanRequest.create({
        data: {
          customerId: customer?.id ?? null, branchId,
          productId: product?.id,
          requestedAmount: dto.requestedAmount === undefined ? undefined : new Prisma.Decimal(dto.requestedAmount),
          requestedTermMonths: dto.requestedTermMonths,
          source: LoanRequestSource.ADVISING,
          topic: dto.topic?.trim() || product?.name || '',
          notes: dto.notes?.trim(), recordedById: actor.id,
        },
      });
      await this.audit.write(tx, {
        actor, action: 'loan_request.created', targetType: 'loan_request', targetId: loanRequest.id, branchId,
        afterState: { source: loanRequest.source, customerId: customer?.id ?? null }, requestId: requestId(request),
      });
      return this.serializeLoanRequest(loanRequest);
    });
  }

  async updateLoanRequestStatus(actor: ActorContext, loanRequestId: string, dto: UpdateLoanRequestStatusDto, request?: ActorRequest) {
    this.assertStaff(actor);
    const row = await this.prisma.loanRequest.findUnique({ where: { id: loanRequestId }, include: { customer: { include: { assignments: { where: { endedAt: null } } } } } });
    if (!row) throw new NotFoundException({ code: 'LOAN_REQUEST_NOT_FOUND' });
    if (row.customer) await this.assertCustomerAccess(actor, 'loan-requests.manage', row.customer);
    else await this.access.assertPermission(actor.id, 'loan-requests.manage', undefined, row.branchId);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.loanRequest.update({ where: { id: row.id }, data: { status: dto.status } });
      await this.audit.write(tx, {
        actor, action: 'loan_request.status.changed', targetType: 'loan_request', targetId: row.id, branchId: row.branchId,
        beforeState: { status: row.status }, afterState: { status: updated.status }, requestId: requestId(request),
      });
      return this.serializeLoanRequest(updated);
    });
  }

  async listLoanContracts(actor: ActorContext, query: ContractListQueryDto) {
    const pageSize = query.pageSize ?? 20;
    const search = query.search?.trim();
    const normalizedPhoneSearch = search ? normalizeVietnamesePhoneSearch(search) : '';
    const where: Prisma.LoanContractWhereInput = {
      ...(query.contractId ? { id: query.contractId } : {}),
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.branchId ? { branchId: query.branchId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(search ? {
        OR: [
          { contractNumber: { contains: search, mode: 'insensitive' } },
          { customer: { is: { fullName: { contains: search, mode: 'insensitive' } } } },
          { customer: { is: { cccd: { contains: search, mode: 'insensitive' } } } },
          ...(normalizedPhoneSearch ? [
            { customer: { is: { phoneNormalized: { contains: normalizedPhoneSearch } } } },
          ] : []),
        ],
      } : {}),
    };
    const output = [];
    let scanCursor = query.cursor;
    let hasMore = false;
    const hasGlobalReview = await this.access.hasPermission(actor.id, 'loan-contracts.review', AccessScope.ALL);
    const hasGlobalStatusManage = await this.access.hasPermission(actor.id, 'loan-contracts.status.manage', AccessScope.ALL);

    while (output.length < pageSize) {
      const rows = await this.prisma.loanContract.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...(scanCursor ? { cursor: { id: scanCursor }, skip: 1 } : {}),
        take: 100,
        include: {
          branch: { select: { name: true } },
          createdBy: { select: { displayName: true, username: true } },
          customer: { include: { assignments: { where: { endedAt: null } } } },
        },
      });
      if (rows.length === 0) {
        hasMore = false;
        break;
      }

      let pageFilled = false;
      for (let index = 0; index < rows.length; index += 1) {
        const row = rows[index];
        scanCursor = row.id;
        if (await this.canReadContract(actor, row.customer)) {
          output.push({
            ...this.serializeContract(row),
            customerName: row.customer.fullName,
            branchName: row.branch.name,
            createdBy: row.createdBy
              ? { displayName: row.createdBy.displayName, username: row.createdBy.username }
              : null,
            canReview: row.status === LoanContractStatus.PENDING_REVIEW
              && (hasGlobalReview
                || (row.createdById !== actor.id && await this.access.isBranchManager(actor.id, row.branchId))),
            canComplete: (row.status === LoanContractStatus.APPROVED || row.status === LoanContractStatus.AWAITING_CUSTOMER_CONFIRMATION)
              && (hasGlobalStatusManage
                || (await this.access.isBranchManager(actor.id, row.branchId)
                  && await this.access.hasPermission(actor.id, 'loan-contracts.status.manage', AccessScope.BRANCH, row.branchId))),
          });
        }
        if (output.length === pageSize) {
          hasMore = index < rows.length - 1;
          if (!hasMore && rows.length === 100) {
            hasMore = (await this.prisma.loanContract.findMany({
              where,
              orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
              cursor: { id: row.id },
              skip: 1,
              take: 1,
              select: { id: true },
            })).length > 0;
          }
          pageFilled = true;
          break;
        }
      }

      if (pageFilled) break;
      if (rows.length < 100) {
        hasMore = false;
        break;
      }
      hasMore = true;
    }

    return { items: output, pageSize, nextCursor: hasMore ? scanCursor : null };
  }

  async listLoanContractTypes(actor: ActorContext) {
    return this.prisma.loanContractTypeDefinition.findMany({
      where: { isActive: true },
      select: { code: true, name: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async listContractDocuments(actor: ActorContext, contractId: string) {
    await this.contractForAction(actor, contractId);
    const documents = await this.prisma.loanContractDocument.findMany({
      where: { contractId, deletedAt: null },
      include: { uploadedBy: { select: { displayName: true, username: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return documents.map((document) => ({
      id: document.id,
      fileName: decodeLegacyMultipartFileName(document.fileName),
      mimeType: document.mimeType,
      sizeBytes: document.sizeBytes,
      createdAt: document.createdAt,
      uploadedBy: document.uploadedBy,
      downloadPath: `/loan-contracts/${contractId}/documents/${document.id}/download`,
    }));
  }

  async uploadContractDocument(actor: ActorContext, contractId: string, file: ContractUploadFile | undefined, request?: ActorRequest) {
    this.assertStaff(actor);
    const contract = await this.contractForAction(actor, contractId);
    if (!(await this.isGlobalContractDocumentAdmin(actor))) {
      await this.assertCustomerAccess(actor, 'loan-contracts.manage', contract.customer);
    }
    const fileData = this.validateContractDocument(file);
    const storageKey = await this.documentStorage.put(contractId, fileData.fileName, fileData.buffer, fileData.mimeType);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const document = await tx.loanContractDocument.create({
          data: {
            contractId,
            fileName: fileData.fileName,
            storageKey,
            mimeType: fileData.mimeType,
            sizeBytes: fileData.sizeBytes,
            uploadedById: actor.id,
          },
          include: { uploadedBy: { select: { displayName: true, username: true } } },
        });
        await tx.loanContractChangeHistory.create({
          data: {
            contractId,
            action: 'DOCUMENT_UPLOADED',
            afterState: { fileName: document.fileName, documentId: document.id, sizeBytes: document.sizeBytes },
            changedById: actor.id,
          },
        });
        await this.audit.write(tx, {
          actor,
          action: 'loan_contract.document.uploaded',
          targetType: 'loan_contract',
          targetId: contractId,
          branchId: contract.branchId,
          afterState: { fileName: document.fileName, documentId: document.id, sizeBytes: document.sizeBytes },
          requestId: requestId(request),
        });
        return {
          id: document.id,
          fileName: document.fileName,
          mimeType: document.mimeType,
          sizeBytes: document.sizeBytes,
          createdAt: document.createdAt,
          uploadedBy: document.uploadedBy,
          downloadPath: `/loan-contracts/${contractId}/documents/${document.id}/download`,
        };
      });
    } catch (error) {
      await this.removeDocumentAfterFailedWrite(storageKey, error);
      throw error;
    }
  }

  async replaceContractDocument(
    actor: ActorContext,
    contractId: string,
    documentId: string,
    file: ContractUploadFile | undefined,
    request?: ActorRequest,
  ) {
    this.assertStaff(actor);
    const contract = await this.contractForAction(actor, contractId);
    await this.assertContractDocumentAdmin(actor);
    const existing = await this.prisma.loanContractDocument.findFirst({ where: { id: documentId, contractId, deletedAt: null } });
    if (!existing) throw new NotFoundException({ code: 'LOAN_CONTRACT_DOCUMENT_NOT_FOUND' });

    const fileData = this.validateContractDocument(file);
    const storageKey = await this.documentStorage.put(contractId, fileData.fileName, fileData.buffer, fileData.mimeType);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const current = await tx.loanContractDocument.findFirst({ where: { id: documentId, contractId, deletedAt: null } });
        if (!current) throw new NotFoundException({ code: 'LOAN_CONTRACT_DOCUMENT_NOT_FOUND' });
        const now = new Date();
        await tx.loanContractDocument.update({ where: { id: documentId }, data: { deletedAt: now } });
        const replacement = await tx.loanContractDocument.create({
          data: {
            contractId,
            fileName: fileData.fileName,
            storageKey,
            mimeType: fileData.mimeType,
            sizeBytes: fileData.sizeBytes,
            uploadedById: actor.id,
          },
          include: { uploadedBy: { select: { displayName: true, username: true } } },
        });
        const beforeState = { fileName: current.fileName, documentId: current.id, sizeBytes: current.sizeBytes };
        const afterState = { fileName: replacement.fileName, documentId: replacement.id, sizeBytes: replacement.sizeBytes };
        await tx.loanContractChangeHistory.create({
          data: { contractId, action: 'DOCUMENT_REPLACED', beforeState, afterState, changedById: actor.id },
        });
        await this.audit.write(tx, {
          actor,
          action: 'loan_contract.document.replaced',
          targetType: 'loan_contract',
          targetId: contractId,
          branchId: contract.branchId,
          beforeState,
          afterState,
          requestId: requestId(request),
        });
        return {
          id: replacement.id,
          fileName: replacement.fileName,
          mimeType: replacement.mimeType,
          sizeBytes: replacement.sizeBytes,
          createdAt: replacement.createdAt,
          uploadedBy: replacement.uploadedBy,
          downloadPath: `/loan-contracts/${contractId}/documents/${replacement.id}/download`,
        };
      });
    } catch (error) {
      await this.removeDocumentAfterFailedWrite(storageKey, error);
      throw error;
    }
  }

  async deleteContractDocument(actor: ActorContext, contractId: string, documentId: string, request?: ActorRequest) {
    this.assertStaff(actor);
    const contract = await this.contractForAction(actor, contractId);
    await this.assertContractDocumentAdmin(actor);
    const document = await this.prisma.loanContractDocument.findFirst({ where: { id: documentId, contractId, deletedAt: null } });
    if (!document) throw new NotFoundException({ code: 'LOAN_CONTRACT_DOCUMENT_NOT_FOUND' });

    return this.prisma.$transaction(async (tx) => {
      const deletedAt = new Date();
      const result = await tx.loanContractDocument.updateMany({
        where: { id: documentId, contractId, deletedAt: null },
        data: { deletedAt },
      });
      if (result.count !== 1) throw new NotFoundException({ code: 'LOAN_CONTRACT_DOCUMENT_NOT_FOUND' });
      const beforeState = { fileName: document.fileName, documentId: document.id, sizeBytes: document.sizeBytes };
      const afterState = { deletedAt: deletedAt.toISOString() };
      await tx.loanContractChangeHistory.create({
        data: { contractId, action: 'DOCUMENT_SOFT_DELETED', beforeState, afterState, changedById: actor.id },
      });
      await this.audit.write(tx, {
        actor,
        action: 'loan_contract.document.soft_deleted',
        targetType: 'loan_contract',
        targetId: contractId,
        branchId: contract.branchId,
        beforeState,
        afterState,
        requestId: requestId(request),
      });
      return { id: documentId, deletedAt };
    });
  }

  async getContractDocumentFile(actor: ActorContext, contractId: string, documentId: string) {
    await this.contractForAction(actor, contractId);
    const document = await this.prisma.loanContractDocument.findFirst({
      where: { id: documentId, contractId, deletedAt: null },
      select: { fileName: true, storageKey: true, mimeType: true },
    });
    if (!document) throw new NotFoundException({ code: 'LOAN_CONTRACT_DOCUMENT_NOT_FOUND' });
    const stream = await this.documentStorage.read(document.storageKey);
    return { stream, fileName: decodeLegacyMultipartFileName(document.fileName), mimeType: document.mimeType };
  }

  async getContractHistory(actor: ActorContext, contractId: string) {
    await this.contractForAction(actor, contractId);
    const [statusHistory, changeHistory] = await Promise.all([
      this.prisma.loanContractStatusHistory.findMany({
        where: { contractId },
        include: {
          changedBy: { select: { displayName: true, username: true } },
          changedByCustomer: { select: { fullName: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.loanContractChangeHistory.findMany({
        where: { contractId },
        include: { changedBy: { select: { displayName: true, username: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
    ]);

    const items = [
      ...statusHistory.map((entry) => ({
        id: entry.id,
        action: 'STATUS_CHANGED',
        beforeState: { status: entry.fromStatus },
        afterState: { status: entry.toStatus, reason: entry.reason },
        changedBy: entry.changedBy ?? (entry.changedByCustomer ? { displayName: entry.changedByCustomer.fullName, username: null } : null),
        createdAt: entry.createdAt,
      })),
      ...changeHistory.map((entry) => ({
        id: entry.id,
        action: entry.action,
        beforeState: entry.beforeState,
        afterState: entry.afterState,
        changedBy: entry.changedBy,
        createdAt: entry.createdAt,
      })),
    ];
    items.sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime());
    return { items };
  }

  private validateContractDocument(file: ContractUploadFile | undefined) {
    if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
      throw new BadRequestException({ code: 'LOAN_CONTRACT_DOCUMENT_REQUIRED' });
    }
    if (file.size !== file.buffer.length || file.size > CONTRACT_DOCUMENT_MAX_BYTES) {
      throw new BadRequestException({ code: 'LOAN_CONTRACT_DOCUMENT_SIZE_INVALID' });
    }

    const fileName = basename(file.originalname.replace(/\\/g, '/')).replace(/[\u0000-\u001f\u007f]/g, '').trim();
    const extension = extname(fileName).toLowerCase();
    const mimeType = CONTRACT_DOCUMENT_MIME_TYPES[extension];
    if (Buffer.byteLength(fileName, 'utf8') > CONTRACT_DOCUMENT_STORAGE_FILE_NAME_MAX_BYTES) {
      throw new BadRequestException({ code: 'LOAN_CONTRACT_DOCUMENT_NAME_TOO_LONG' });
    }
    if (
      !fileName
      || fileName.length > 255
      || /[<>:"|?*]/.test(fileName)
      || /[. ]$/.test(fileName)
      || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(fileName)
      || !mimeType
      || file.mimetype !== mimeType
    ) {
      throw new BadRequestException({ code: 'LOAN_CONTRACT_DOCUMENT_TYPE_INVALID' });
    }

    const signatureIsValid = extension === '.pdf'
      ? file.buffer.subarray(0, 5).toString('ascii') === '%PDF-'
      : extension === '.png'
        ? file.buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
        : extension === '.jpg' || extension === '.jpeg'
          ? file.buffer[0] === 0xff && file.buffer[1] === 0xd8 && file.buffer[2] === 0xff
          : file.buffer[0] === 0x50
          && file.buffer[1] === 0x4b
          && file.buffer[2] === 0x03
          && file.buffer[3] === 0x04
          && file.buffer.includes(Buffer.from('[Content_Types].xml'))
          && file.buffer.includes(Buffer.from('word/document.xml'));
    if (!signatureIsValid) throw new BadRequestException({ code: 'LOAN_CONTRACT_DOCUMENT_CONTENT_INVALID' });

    return { fileName, mimeType, sizeBytes: file.size, buffer: file.buffer };
  }

  async createLoanContract(actor: ActorContext, dto: CreateLoanContractDto, request?: ActorRequest) {
    const customer = await this.customerOrThrow(dto.customerId);
    this.assertStaff(actor);
    await this.assertCustomerAccess(actor, 'loan-contracts.manage', customer);
    const loanRequest = dto.loanRequestId
      ? await this.prisma.loanRequest.findUnique({ where: { id: dto.loanRequestId } })
      : null;
    if (dto.loanRequestId && !loanRequest) throw new NotFoundException({ code: 'LOAN_REQUEST_NOT_FOUND' });
    if (loanRequest && loanRequest.customerId !== customer.id) throw new BadRequestException({ code: 'LOAN_REQUEST_CUSTOMER_MISMATCH' });
    if (dto.productId && loanRequest?.productId && dto.productId !== loanRequest.productId) {
      throw new BadRequestException({ code: 'LOAN_REQUEST_PRODUCT_MISMATCH' });
    }
    const productId = dto.productId ?? loanRequest?.productId ?? null;
    const product = productId ? await this.loanProductOrThrow(productId) : null;
    let calculation: Awaited<ReturnType<CustomersService['calculateLoanProduct']>> | null = null;
    let formula: Prisma.LoanProductFormulaVersionGetPayload<object> | null = null;
    let loanAmount: Prisma.Decimal | null = null;
    let termMonths = dto.termMonths ?? loanRequest?.requestedTermMonths ?? null;
    if (product) {
      await this.assertLoanProductAccess(actor, 'loan-products.read', product);
      if (product.status !== LoanProductStatus.ACTIVE) throw new ConflictException({ code: 'LOAN_PRODUCT_NOT_ACTIVE' });
      if (product.branchId && product.branchId !== customer.branchId) throw new NotFoundException({ code: 'LOAN_PRODUCT_NOT_FOUND' });
      const amountValue = dto.loanAmount ?? loanRequest?.requestedAmount?.toString();
      if (!amountValue || termMonths === null) throw new BadRequestException({ code: 'LOAN_CONTRACT_PRODUCT_INPUT_REQUIRED' });
      loanAmount = new Prisma.Decimal(amountValue);
      calculation = await this.calculateLoanProduct(actor, product.id, {
        principal: loanAmount.toString(),
        termMonths,
        formulaInputs: dto.formulaInputs,
      });
      formula = await this.prisma.loanProductFormulaVersion.findUnique({
        where: { productId_version: { productId: product.id, version: calculation.formulaVersion } },
      });
      if (!formula) throw new ConflictException({ code: 'LOAN_PRODUCT_FORMULA_REQUIRED' });
    }
    if (!product && !dto.packageName?.trim()) throw new BadRequestException({ code: 'CONTRACT_PACKAGE_NAME_REQUIRED' });
    if (!product && !customContractLoanTypes.has(dto.loanType?.trim() ?? '')) {
      throw new BadRequestException({ code: 'CONTRACT_LOAN_TYPE_REQUIRED' });
    }
    validatePaymentMethod(dto.paymentMethod, dto.principalGraceMonths, `${product?.name ?? dto.packageName ?? ''} ${product?.loanType ?? dto.loanType ?? ''}`);
    const customFields = normalizeContractCustomFields(dto.customFields);
    const providedContractNumber = dto.contractNumber?.trim();
    if (!product && !providedContractNumber) throw new BadRequestException({ code: 'CONTRACT_NUMBER_REQUIRED' });
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (product && formula && loanAmount && termMonths !== null && calculation) {
          const currentProduct = await tx.loanProduct.findUnique({
            where: { id: product.id },
            select: { status: true, currentFormulaVersion: true },
          });
          if (!currentProduct || currentProduct.status !== LoanProductStatus.ACTIVE || currentProduct.currentFormulaVersion !== formula.version) {
            throw new ConflictException({ code: 'LOAN_PRODUCT_CHANGED_DURING_CONTRACT_CREATION' });
          }
        }
        if (loanRequest && await tx.loanContract.findFirst({ where: { loanRequestId: loanRequest.id }, select: { id: true } })) {
          throw new ConflictException({ code: 'LOAN_REQUEST_ALREADY_CONVERTED' });
        }
        let baseContractNumber: string;
        if (product) {
          baseContractNumber = `${product.code}_HĐ_${contractDateCode()}`;
        } else if (providedContractNumber) {
          baseContractNumber = providedContractNumber;
        } else {
          throw new BadRequestException({ code: 'CONTRACT_NUMBER_REQUIRED' });
        }
        let contractNumber = baseContractNumber;
        if (product) {
          let suffix = 2;
          while (await tx.loanContract.findUnique({ where: { contractNumber }, select: { id: true } })) {
            contractNumber = `${baseContractNumber}_${suffix}`;
            suffix += 1;
          }
        }
        const formulaSnapshot = product && formula ? {
          product: {
            id: product.id,
            code: product.code,
            name: product.name,
            loanType: product.loanType,
            source: product.source,
            description: product.description,
            minAmount: product.minAmount?.toFixed(2) ?? null,
            maxAmount: product.maxAmount?.toFixed(2) ?? null,
            minTermMonths: product.minTermMonths,
            maxTermMonths: product.maxTermMonths,
            annualInterestRate: product.annualInterestRate.toFixed(4),
          },
          formula: {
            version: formula.version,
            interestFormula: formula.interestFormula,
            monthlyPaymentFormula: formula.monthlyPaymentFormula,
            variables: formula.variables,
          },
        } : undefined;
        const contract = await tx.loanContract.create({
          data: {
            customerId: customer.id,
            branchId: customer.branchId,
            productId: product?.id,
            loanRequestId: loanRequest?.id,
            formulaVersionId: formula?.id,
            contractNumber,
            contractType: 'UNCLASSIFIED',
            packageCode: product?.code,
            packageName: product?.name ?? dto.packageName!.trim(),
            packageVersion: formula ? String(formula.version) : null,
            loanType: product?.loanType ?? dto.loanType?.trim(),
            termMonths,
            paymentMethod: dto.paymentMethod ?? null,
            principalGraceMonths: dto.paymentMethod === 'PRINCIPAL_GRACE' ? dto.principalGraceMonths ?? null : null,
            loanAmount,
            annualInterestRate: product?.annualInterestRate,
            interestAmount: calculation ? new Prisma.Decimal(calculation.outputs.interestAmount) : null,
            monthlyPayment: calculation ? new Prisma.Decimal(calculation.outputs.monthlyPayment) : null,
            formulaSnapshot,
            formulaInputs: calculation?.inputs as Prisma.InputJsonValue | undefined,
            formulaOutputs: calculation?.outputs as Prisma.InputJsonValue | undefined,
            notes: dto.notes?.trim() || null,
            customFields,
            createdById: actor.id,
            status: 'PENDING_REVIEW',
          },
        });
        await tx.loanContractStatusHistory.create({ data: { contractId: contract.id, toStatus: 'PENDING_REVIEW', reason: 'Tạo hợp đồng mới, chuyển sang trạng thái chờ duyệt.', changedById: actor.id } });
        await this.audit.write(tx, {
          actor, action: 'loan_contract.created', targetType: 'loan_contract', targetId: contract.id, branchId: customer.branchId,
          afterState: { customerId: customer.id, contractNumber: contract.contractNumber, productId: product?.id, formulaVersion: formula?.version }, requestId: requestId(request),
        });
        return this.serializeContract(contract);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({ code: 'CONTRACT_NUMBER_EXISTS' });
      }
      throw error;
    }
  }

  async updateLoanContract(actor: ActorContext, contractId: string, dto: UpdateLoanContractDto, request?: ActorRequest) {
    this.assertStaff(actor);
    const contract = await this.contractForAction(actor, contractId);
    await this.assertCustomerAccess(actor, 'loan-contracts.manage', contract.customer);
    if (!['PENDING_REVIEW', 'REJECTED'].includes(contract.status)) {
      throw new ConflictException({ code: 'CONTRACT_NOT_EDITABLE' });
    }
    if (contract.version !== dto.version) throw new ConflictException({ code: 'CONTRACT_VERSION_CONFLICT' });

    const suppliedFields = Object.keys(dto).filter((key) => key !== 'version');
    if (dto.contractType !== undefined && suppliedFields.every((key) => key === 'contractType')) {
      const contractType = dto.contractType.trim();
      if (!contractType) throw new BadRequestException({ code: 'CONTRACT_TYPE_REQUIRED' });
      const typeDefinition = await this.prisma.loanContractTypeDefinition.findFirst({ where: { code: contractType, isActive: true }, select: { code: true } });
      if (!typeDefinition) throw new BadRequestException({ code: 'CONTRACT_TYPE_NOT_FOUND' });
      const beforeState = { contractType: contract.contractType };
      const afterState = { contractType };
      return this.prisma.$transaction(async (tx) => {
        const updatedCount = await tx.loanContract.updateMany({
          where: { id: contract.id, version: dto.version, status: { in: ['PENDING_REVIEW', 'REJECTED'] } },
          data: { contractType, version: { increment: 1 } },
        });
        if (updatedCount.count !== 1) throw new ConflictException({ code: 'CONTRACT_VERSION_CONFLICT' });
        await tx.loanContractChangeHistory.create({
          data: { contractId: contract.id, action: 'CONTRACT_TYPE_UPDATED', beforeState, afterState, changedById: actor.id },
        });
        await this.audit.write(tx, {
          actor,
          action: 'loan_contract.type_updated',
          targetType: 'loan_contract',
          targetId: contract.id,
          branchId: contract.branchId,
          beforeState,
          afterState,
          requestId: requestId(request),
        });
        const updated = await tx.loanContract.findUnique({ where: { id: contract.id } });
        if (!updated) throw new NotFoundException({ code: 'LOAN_CONTRACT_NOT_FOUND' });
        return this.serializeContract(updated);
      });
    }

    const packageName = dto.packageName?.trim() ?? contract.packageName;
    const loanType = dto.loanType?.trim() ?? contract.loanType;
    const termMonths = dto.termMonths === undefined ? contract.termMonths : dto.termMonths;
    const loanAmount = dto.loanAmount === undefined
      ? contract.loanAmount
      : dto.loanAmount === null
        ? null
        : new Prisma.Decimal(dto.loanAmount);
    const paymentMethod = dto.paymentMethod === undefined ? contract.paymentMethod : dto.paymentMethod;
    const principalGraceMonths = dto.principalGraceMonths === undefined ? contract.principalGraceMonths : dto.principalGraceMonths;
    const customFields = dto.customFields === undefined
      ? normalizeContractCustomFields(contract.customFields)
      : normalizeContractCustomFields(dto.customFields);
    const notes = dto.notes === undefined ? contract.notes : dto.notes.trim() || null;
    const isCatalogContract = contract.productId !== null;
    if (isCatalogContract && dto.contractNumber !== undefined && dto.contractNumber.trim() !== contract.contractNumber) {
      throw new BadRequestException({ code: 'CATALOG_CONTRACT_NUMBER_IMMUTABLE' });
    }
    if (!packageName || !loanType) throw new BadRequestException({ code: 'CONTRACT_PACKAGE_DETAILS_REQUIRED' });
    validatePaymentMethod(paymentMethod, principalGraceMonths, `${packageName} ${loanType}`);
    if (dto.contractNumber !== undefined && !dto.contractNumber.trim()) {
      throw new BadRequestException({ code: 'CONTRACT_NUMBER_REQUIRED' });
    }

    let formulaSnapshot: Prisma.InputJsonValue | undefined;
    let formulaInputs: Prisma.InputJsonValue | undefined;
    let formulaOutputs: Prisma.InputJsonValue | undefined;
    let interestAmount: Prisma.Decimal | null | undefined;
    let monthlyPayment: Prisma.Decimal | null | undefined;

    if (isCatalogContract) {
      if (!loanAmount || termMonths === null) {
        throw new BadRequestException({ code: 'LOAN_CONTRACT_PRODUCT_INPUT_REQUIRED' });
      }
      const snapshot = contract.formulaSnapshot;
      if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
        throw new ConflictException({ code: 'LOAN_CONTRACT_FORMULA_SNAPSHOT_REQUIRED' });
      }
      const snapshotObject = snapshot as Prisma.JsonObject;
      const productSnapshotValue = snapshotObject.product;
      const formulaSnapshotValue = snapshotObject.formula;
      if (
        !productSnapshotValue || typeof productSnapshotValue !== 'object' || Array.isArray(productSnapshotValue)
        || !formulaSnapshotValue || typeof formulaSnapshotValue !== 'object' || Array.isArray(formulaSnapshotValue)
      ) {
        throw new ConflictException({ code: 'LOAN_CONTRACT_FORMULA_SNAPSHOT_REQUIRED' });
      }
      const productSnapshot = productSnapshotValue as Prisma.JsonObject;
      const formula = formulaSnapshotValue as Prisma.JsonObject;
      const annualRateValue = productSnapshot.annualInterestRate;
      const interestFormula = formula.interestFormula;
      const monthlyPaymentFormula = formula.monthlyPaymentFormula;
      if (
        typeof annualRateValue !== 'string'
        || typeof interestFormula !== 'string'
        || typeof monthlyPaymentFormula !== 'string'
      ) {
        throw new ConflictException({ code: 'LOAN_CONTRACT_FORMULA_SNAPSHOT_REQUIRED' });
      }

      const minimumAmount = typeof productSnapshot.minAmount === 'string'
        ? new Prisma.Decimal(productSnapshot.minAmount)
        : null;
      const maximumAmount = typeof productSnapshot.maxAmount === 'string'
        ? new Prisma.Decimal(productSnapshot.maxAmount)
        : null;
      const minimumTerm = typeof productSnapshot.minTermMonths === 'number' ? productSnapshot.minTermMonths : null;
      const maximumTerm = typeof productSnapshot.maxTermMonths === 'number' ? productSnapshot.maxTermMonths : null;
      if (
        (minimumAmount && loanAmount.lessThan(minimumAmount))
        || (maximumAmount && loanAmount.greaterThan(maximumAmount))
        || (minimumTerm !== null && termMonths < minimumTerm)
        || (maximumTerm !== null && termMonths > maximumTerm)
      ) {
        throw new BadRequestException({ code: 'LOAN_PRODUCT_LIMITS_NOT_MET' });
      }

      try {
        const variables = validateLoanFormulaVariables(formula.variables);
        const storedInputs = contract.formulaInputs && typeof contract.formulaInputs === 'object'
          && !Array.isArray(contract.formulaInputs)
          ? contract.formulaInputs as Prisma.JsonObject
          : {};
        const suppliedVariables = Object.fromEntries(
          variables
            .filter(({ key }) => typeof storedInputs[key] === 'string')
            .map(({ key }) => [key, storedInputs[key] as string]),
        );
        const normalized = normalizeLoanFormulaInputs(variables, suppliedVariables, {
          principal: loanAmount.toFixed(2),
          annualRatePercent: annualRateValue,
          termMonths,
        });
        const calculatedInterest = evaluateLoanFormula(interestFormula, normalized.values)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
        const calculatedMonthlyPayment = evaluateLoanFormula(monthlyPaymentFormula, normalized.values)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
        if (calculatedInterest.isNegative() || calculatedMonthlyPayment.isNegative()) {
          throw new BadRequestException({ code: 'LOAN_FORMULA_NEGATIVE_RESULT' });
        }
        interestAmount = calculatedInterest;
        monthlyPayment = calculatedMonthlyPayment;
        formulaInputs = normalized.snapshot as Prisma.InputJsonObject;
        formulaOutputs = {
          interestAmount: calculatedInterest.toFixed(2),
          monthlyPayment: calculatedMonthlyPayment.toFixed(2),
          totalRepayment: loanAmount.plus(calculatedInterest).toFixed(2),
        };
        formulaSnapshot = {
          ...snapshotObject,
          product: { ...productSnapshot, name: packageName, loanType },
        };
      } catch (error) {
        if (error instanceof LoanFormulaError) throw new BadRequestException({ code: error.code });
        throw error;
      }
    }

    const beforeState = {
      contractNumber: contract.contractNumber,
      contractType: contract.contractType,
      packageName: contract.packageName,
      loanType: contract.loanType,
      paymentMethod: contract.paymentMethod,
      principalGraceMonths: contract.principalGraceMonths,
      loanAmount: contract.loanAmount?.toFixed(2) ?? null,
      termMonths: contract.termMonths,
      customFields: normalizeContractCustomFields(contract.customFields),
      notes: contract.notes,
      status: contract.status,
    };
    const afterState = {
      contractNumber: isCatalogContract ? contract.contractNumber : dto.contractNumber?.trim() ?? contract.contractNumber,
      contractType: dto.contractType?.trim() || contract.contractType,
      packageName,
      loanType,
      paymentMethod,
      principalGraceMonths,
      loanAmount: loanAmount?.toFixed(2) ?? null,
      termMonths,
      customFields,
      notes,
      status: 'PENDING_REVIEW',
    };

    if (dto.contractType !== undefined) {
      const typeDefinition = await this.prisma.loanContractTypeDefinition.findFirst({
        where: { code: afterState.contractType, isActive: true },
        select: { code: true },
      });
      if (!typeDefinition) throw new BadRequestException({ code: 'CONTRACT_TYPE_NOT_FOUND' });
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const updatedCount = await tx.loanContract.updateMany({
          where: {
            id: contract.id,
            version: dto.version,
            status: { in: ['PENDING_REVIEW', 'REJECTED'] },
          },
          data: {
            contractNumber: afterState.contractNumber,
            contractType: afterState.contractType,
            packageName,
            loanType,
            paymentMethod,
            principalGraceMonths,
            termMonths,
            loanAmount,
            customFields,
            notes,
            ...(isCatalogContract ? {
              formulaSnapshot,
              formulaInputs,
              formulaOutputs,
              interestAmount,
              monthlyPayment,
            } : {}),
            status: 'PENDING_REVIEW',
            approvedById: null,
            approvedAt: null,
            version: { increment: 1 },
          },
        });
        if (updatedCount.count !== 1) throw new ConflictException({ code: 'CONTRACT_VERSION_CONFLICT' });

        await tx.loanContractStatusHistory.create({
          data: {
            contractId: contract.id,
            fromStatus: contract.status,
            toStatus: 'PENDING_REVIEW',
            reason: 'Thông tin hợp đồng đã được cập nhật và chuyển lại sang chờ duyệt.',
            changedById: actor.id,
          },
        });
        await tx.loanContractChangeHistory.create({
          data: { contractId: contract.id, action: 'CONTRACT_UPDATED', beforeState, afterState, changedById: actor.id },
        });
        await this.audit.write(tx, {
          actor,
          action: 'loan_contract.updated',
          targetType: 'loan_contract',
          targetId: contract.id,
          branchId: contract.branchId,
          beforeState,
          afterState,
          requestId: requestId(request),
        });
        const updated = await tx.loanContract.findUnique({ where: { id: contract.id } });
        if (!updated) throw new NotFoundException({ code: 'LOAN_CONTRACT_NOT_FOUND' });
        return this.serializeContract(updated);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({ code: 'CONTRACT_NUMBER_EXISTS' });
      }
      throw error;
    }
  }

  async ingestExternalContract(actor: ActorContext, dto: ExternalLoanContractDto, idempotencyKey: string | undefined, request?: ActorRequest) {
    this.assertStaff(actor);
    if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 200) throw new BadRequestException({ code: 'IDEMPOTENCY_KEY_REQUIRED' });
    if (await this.access.hasManagedBranches(actor.id) && !(await this.access.hasPermission(actor.id, 'loan-contracts.ingest', AccessScope.ALL)) &&
      !(await this.access.isBranchManager(actor.id, dto.branchId))) throw new ForbiddenException({ code: 'BRANCH_MANAGER_WRITE_DIRECT_BRANCH_ONLY' });
    await this.access.assertPermission(actor.id, 'loan-contracts.ingest', AccessScope.BRANCH, dto.branchId);
    const branch = await this.prisma.branch.findUnique({ where: { id: dto.branchId }, select: { id: true, status: true } });
    if (!branch || branch.status !== 'ACTIVE') throw new ConflictException({ code: 'BRANCH_NOT_READY' });
    const phone = normalizeVietnamesePhone(dto.customerPhone);
    const dob = dto.customerDateOfBirth ? new Date(dto.customerDateOfBirth) : null;
    const name = dto.customerFullName.trim();
    const normalized = normalizeCustomerName(name);
    const sourceSystem = dto.sourceSystem.trim();
    const externalContractId = dto.externalContractId.trim();
    const keyHash = createHash('sha256').update(idempotencyKey).digest('hex');
    const payloadHash = createHmac('sha256', process.env.AUTH_ACCESS_TOKEN_SECRET ?? '').update(JSON.stringify({
      sourceSystem, externalContractId, contractNumber: dto.contractNumber.trim(),
      packageCode: dto.packageCode?.trim() ?? null, packageName: dto.packageName.trim(), packageVersion: dto.packageVersion?.trim() ?? null,
      loanType: dto.loanType?.trim() ?? null, termMonths: dto.termMonths ?? null, sourceUpdatedAt: dto.sourceUpdatedAt ?? null,
      customerFullName: name, customerPhone: phone, customerDateOfBirth: dto.customerDateOfBirth ?? null,
      customerEmail: normalizeCustomerEmail(dto.customerEmail), branchId: dto.branchId,
    })).digest('hex');
    const existing = await this.prisma.loanContract.findFirst({
      where: {
        OR: [
          { sourceSystem, externalContractId },
          { idempotencyKeyHash: keyHash },
        ]
      }
    });
    if (existing) {
      if (existing.sourcePayloadHash !== payloadHash) throw new ConflictException({ code: 'IDEMPOTENCY_CONFLICT' });
      return { ...this.serializeContract(existing), replayed: true };
    }
    try {
      return await this.prisma.$transaction(async (tx) => {
        const matches = await tx.customer.findMany({ where: { phoneNormalized: phone, branchId: dto.branchId, deletedAt: null }, take: 3, include: { assignments: { where: { endedAt: null } } } });
        const exact = matches.filter((candidate) => candidate.normalizedName === normalized && (!dob || candidate.dateOfBirth?.getTime() === dob.getTime()));
        // Attach only to one unambiguous exact identity. Otherwise create a separate unverified customer for manual duplicate review.
        const customer = exact.length === 1 ? exact[0] : await tx.customer.create({
          data: {
            fullName: name, normalizedName: normalized, phone, phoneNormalized: phone,
            dateOfBirth: dob, email: normalizeCustomerEmail(dto.customerEmail), emailNormalized: normalizeCustomerEmail(dto.customerEmail),
            provenance: `external:${dto.sourceSystem}`, verificationStatus: 'UNVERIFIED', branchId: dto.branchId
          },
          include: { assignments: { where: { endedAt: null } } },
        });
        if (exact.length !== 1) await this.syncDuplicateCandidates(tx, customer);
        const contract = await tx.loanContract.create({
          data: {
            customerId: customer.id, branchId: dto.branchId, contractNumber: dto.contractNumber.trim(),
            packageCode: dto.packageCode?.trim(), packageName: dto.packageName.trim(), packageVersion: dto.packageVersion?.trim(),
            loanType: dto.loanType?.trim(), termMonths: dto.termMonths, sourceSystem,
            externalContractId, sourceUpdatedAt: dto.sourceUpdatedAt ? new Date(dto.sourceUpdatedAt) : undefined,
            sourcePayloadHash: payloadHash, idempotencyKeyHash: keyHash, createdById: actor.id, status: 'PENDING_REVIEW',
          }
        });
        await tx.loanContractStatusHistory.create({ data: { contractId: contract.id, toStatus: 'PENDING_REVIEW', reason: 'Tiếp nhận từ hệ thống ngoài, chuyển sang trạng thái chờ duyệt.', changedById: actor.id } });
        await this.audit.write(tx, {
          actor, action: 'loan_contract.external_ingested', targetType: 'loan_contract', targetId: contract.id, branchId: dto.branchId,
          afterState: { sourceSystem: dto.sourceSystem, externalContractId: dto.externalContractId, sourcePayloadHash: payloadHash, customerCreated: exact.length !== 1 }, requestId: requestId(request)
        });
        return { ...this.serializeContract(contract), customerCreated: exact.length !== 1, replayed: false };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const raced = await this.prisma.loanContract.findFirst({
          where: {
            OR: [
              { sourceSystem, externalContractId }, { idempotencyKeyHash: keyHash },
            ]
          }
        });
        if (raced?.sourcePayloadHash === payloadHash) return { ...this.serializeContract(raced), replayed: true };
        throw new ConflictException({ code: raced ? 'IDEMPOTENCY_CONFLICT' : 'CONTRACT_NUMBER_EXISTS' });
      }
      throw error;
    }
  }

  async approveContract(actor: ActorContext, contractId: string, request?: ActorRequest) {
    const contract = await this.contractForAction(actor, contractId);
    const hasGlobalReview = await this.access.hasPermission(actor.id, 'loan-contracts.review', AccessScope.ALL);
    await this.assertBranchManagePermission(actor, 'loan-contracts.review', contract.branchId);
    if (contract.createdById === actor.id && !hasGlobalReview) throw new ForbiddenException({ code: 'CONTRACT_CREATOR_CANNOT_REVIEW' });
    if (!hasGlobalReview && !await this.access.isBranchManager(actor.id, contract.branchId)) throw new ForbiddenException({ code: 'DIRECT_BRANCH_MANAGER_REQUIRED' });
    if (contract.status !== 'PENDING_REVIEW') throw new ConflictException({ code: 'CONTRACT_NOT_PENDING_REVIEW' });
    return this.changeContractStatus(actor, contract, 'APPROVED', 'Hợp đồng đã được duyệt.', request, { approvedBy: { connect: { id: actor.id } }, approvedAt: new Date() });
  }

  async rejectContract(actor: ActorContext, contractId: string, reason: string, request?: ActorRequest) {
    const contract = await this.contractForAction(actor, contractId);
    const hasGlobalReview = await this.access.hasPermission(actor.id, 'loan-contracts.review', AccessScope.ALL);
    await this.assertBranchManagePermission(actor, 'loan-contracts.review', contract.branchId);
    if (contract.createdById === actor.id && !hasGlobalReview) throw new ForbiddenException({ code: 'CONTRACT_CREATOR_CANNOT_REVIEW' });
    if (!hasGlobalReview && !await this.access.isBranchManager(actor.id, contract.branchId)) throw new ForbiddenException({ code: 'DIRECT_BRANCH_MANAGER_REQUIRED' });
    if (contract.status !== 'PENDING_REVIEW') throw new ConflictException({ code: 'CONTRACT_NOT_PENDING_REVIEW' });
    return this.changeContractStatus(actor, contract, 'REJECTED', reason.trim(), request);
  }

  async completeContract(actor: ActorContext, contractId: string, reason: string, request?: ActorRequest) {
    this.assertStaff(actor);
    const contract = await this.contractForAction(actor, contractId);
    const hasGlobalStatusPermission = await this.access.hasPermission(
      actor.id,
      'loan-contracts.status.manage',
      AccessScope.ALL,
    );
    await this.assertBranchManagePermission(actor, 'loan-contracts.status.manage', contract.branchId);
    if (!hasGlobalStatusPermission && !await this.access.isBranchManager(actor.id, contract.branchId)) {
      throw new ForbiddenException({ code: 'DIRECT_BRANCH_MANAGER_REQUIRED' });
    }
    if (contract.status !== LoanContractStatus.APPROVED && contract.status !== LoanContractStatus.AWAITING_CUSTOMER_CONFIRMATION) {
      throw new ConflictException({ code: 'CONTRACT_NOT_READY_FOR_COMPLETION' });
    }

    return this.prisma.$transaction(async (tx) => {
      const completedAt = new Date();
      const updatedCount = await tx.loanContract.updateMany({
        where: { id: contract.id, status: contract.status },
        data: { status: LoanContractStatus.COMPLETED, completedAt },
      });
      if (updatedCount.count !== 1) throw new ConflictException({ code: 'CONTRACT_NOT_READY_FOR_COMPLETION' });

      const completionReason = reason.trim();
      await tx.loanContractStatusHistory.create({
        data: {
          contractId: contract.id,
          fromStatus: contract.status,
          toStatus: LoanContractStatus.COMPLETED,
          reason: completionReason,
          changedById: actor.id,
        },
      });
      await this.audit.write(tx, {
        actor,
        action: 'loan_contract.completed',
        targetType: 'loan_contract',
        targetId: contract.id,
        branchId: contract.branchId,
        reason: completionReason,
        beforeState: { status: contract.status },
        afterState: { status: LoanContractStatus.COMPLETED, completedAt },
        requestId: requestId(request),
      });
      return this.serializeContract({
        ...contract,
        status: LoanContractStatus.COMPLETED,
        completedAt,
      });
    });
  }

  async recordLoanContractDisbursement(
    actor: ActorContext,
    contractId: string,
    dto: CreateLoanContractDisbursementDto,
    idempotencyKey: string | undefined,
    request?: ActorRequest,
  ) {
    this.assertStaff(actor);
    if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 200) {
      throw new BadRequestException({ code: 'IDEMPOTENCY_KEY_REQUIRED' });
    }

    const contract = await this.contractForAction(actor, contractId);
    const hasGlobalStatusPermission = await this.access.hasPermission(
      actor.id,
      'loan-contracts.status.manage',
      AccessScope.ALL,
    );
    await this.assertBranchManagePermission(actor, 'loan-contracts.status.manage', contract.branchId);
    if (!hasGlobalStatusPermission && !await this.access.isBranchManager(actor.id, contract.branchId)) {
      throw new ForbiddenException({ code: 'DIRECT_BRANCH_MANAGER_REQUIRED' });
    }
    if (contract.status !== LoanContractStatus.COMPLETED || !contract.completedAt) {
      throw new ConflictException({ code: 'CONTRACT_NOT_COMPLETED' });
    }
    const contractAmount = contract.loanAmount;
    if (!contractAmount || contractAmount.lte(0)) {
      throw new ConflictException({ code: 'CONTRACT_AMOUNT_REQUIRED' });
    }

    const amount = new Prisma.Decimal(dto.amount);
    const disbursedAt = new Date(dto.disbursedAt);
    const now = new Date();
    if (disbursedAt > now) throw new BadRequestException({ code: 'DISBURSEMENT_DATE_IN_FUTURE' });
    if (contract.approvedAt && disbursedAt < contract.approvedAt) {
      throw new BadRequestException({ code: 'DISBURSEMENT_BEFORE_APPROVAL' });
    }
    if (disbursedAt < contract.completedAt) {
      throw new BadRequestException({ code: 'DISBURSEMENT_BEFORE_CONTRACT_COMPLETION' });
    }

    const idempotencyKeyHash = createHash('sha256').update(idempotencyKey).digest('hex');
    const requestPayloadHash = createHash('sha256')
      .update(JSON.stringify({ contractId, amount: amount.toFixed(2), disbursedAt: disbursedAt.toISOString() }))
      .digest('hex');
    const existing = await this.prisma.loanContractDisbursement.findUnique({
      where: { idempotencyKeyHash },
    });
    if (existing) {
      if (existing.requestPayloadHash !== requestPayloadHash) {
        throw new ConflictException({ code: 'IDEMPOTENCY_KEY_REUSED' });
      }
      return this.serializeLoanContractDisbursement(existing);
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "LoanContract" WHERE "id" = ${contractId} FOR UPDATE`;
        const alreadyRecorded = await tx.loanContractDisbursement.findUnique({
          where: { idempotencyKeyHash },
        });
        if (alreadyRecorded) {
          if (alreadyRecorded.requestPayloadHash !== requestPayloadHash) {
            throw new ConflictException({ code: 'IDEMPOTENCY_KEY_REUSED' });
          }
          return this.serializeLoanContractDisbursement(alreadyRecorded);
        }

        const existingTotal = await tx.loanContractDisbursement.aggregate({
          where: { contractId },
          _sum: { amount: true },
        });
        const total = (existingTotal._sum.amount ?? new Prisma.Decimal(0)).plus(amount);
        if (total.gt(contractAmount)) {
          throw new ConflictException({
            code: 'DISBURSEMENT_EXCEEDS_CONTRACT_AMOUNT',
            remainingAmount: contractAmount.minus(existingTotal._sum.amount ?? new Prisma.Decimal(0)).toFixed(2),
          });
        }

        const disbursement = await tx.loanContractDisbursement.create({
          data: {
            contractId,
            amount,
            disbursedAt,
            recordedById: actor.id,
            idempotencyKeyHash,
            requestPayloadHash,
          },
        });
        await this.audit.write(tx, {
          actor,
          action: 'loan_contract.disbursement.recorded',
          targetType: 'loan_contract_disbursement',
          targetId: disbursement.id,
          branchId: contract.branchId,
          afterState: {
            contractId,
            amount: disbursement.amount.toFixed(2),
            disbursedAt: disbursement.disbursedAt.toISOString(),
          },
          requestId: requestId(request),
        });
        return this.serializeLoanContractDisbursement(disbursement);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const raced = await this.prisma.loanContractDisbursement.findUnique({
          where: { idempotencyKeyHash },
        });
        if (raced?.requestPayloadHash === requestPayloadHash) {
          return this.serializeLoanContractDisbursement(raced);
        }
        if (raced) throw new ConflictException({ code: 'IDEMPOTENCY_KEY_REUSED' });
      }
      throw error;
    }
  }

  private serializeLoanContractDisbursement(row: {
    id: string;
    contractId: string;
    amount: Prisma.Decimal;
    disbursedAt: Date;
    createdAt: Date;
  }) {
    return {
      id: row.id,
      contractId: row.contractId,
      amount: row.amount.toFixed(2),
      disbursedAt: row.disbursedAt,
      createdAt: row.createdAt,
    };
  }

  private async contractForAction(actor: ActorContext, id: string) {
    const contract = await this.prisma.loanContract.findUnique({
      where: { id },
      include: { customer: { include: { assignments: { where: { endedAt: null } } } } },
    });
    if (!contract) throw new NotFoundException({ code: 'LOAN_CONTRACT_NOT_FOUND' });
    await this.assertCustomerAccess(actor, 'loan-contracts.read', contract.customer);
    return contract;
  }

  private async changeContractStatus(actor: ActorContext, contract: Prisma.LoanContractGetPayload<object>, status: 'APPROVED' | 'REJECTED', reason: string, request?: ActorRequest, extra: Prisma.LoanContractUpdateInput = {}) {
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.loanContract.update({ where: { id: contract.id }, data: { status, ...extra } });
      await tx.loanContractStatusHistory.create({ data: { contractId: contract.id, fromStatus: contract.status, toStatus: status, reason, changedById: actor.id } });
      if (status === 'APPROVED') {
        const customer = await tx.customer.findUnique({
          where: { id: contract.customerId },
          select: { id: true, branchId: true, status: true },
        });
        if (!customer) throw new NotFoundException({ code: 'CUSTOMER_NOT_FOUND' });
        if (customer.status !== 'CONVERTED') {
          await tx.customer.update({ where: { id: customer.id }, data: { status: 'CONVERTED' } });
          await tx.customerStatusHistory.create({
            data: {
              customerId: customer.id,
              fromStatus: customer.status,
              toStatus: 'CONVERTED',
              reason: 'Automatically converted after a loan contract was approved',
              changedById: actor.id,
            },
          });
          await this.audit.write(tx, {
            actor,
            action: 'customer.status.changed',
            targetType: 'customer',
            targetId: customer.id,
            branchId: customer.branchId,
            reason: 'A loan contract was approved',
            beforeState: { status: customer.status },
            afterState: { status: 'CONVERTED' },
            requestId: requestId(request),
          });
        }
      }
      await this.audit.write(tx, { actor, action: `loan_contract.${status.toLowerCase()}`, targetType: 'loan_contract', targetId: contract.id, branchId: contract.branchId, reason, beforeState: { status: contract.status }, afterState: { status }, requestId: requestId(request) });
      return this.serializeContract(updated);
    });
  }

  private contractContentHash(contract: { id: string; version: number; contractNumber: string; packageCode: string | null; packageName: string; packageVersion: string | null; loanType: string | null; termMonths: number | null }) {
    return createHash('sha256').update(JSON.stringify({ id: contract.id, version: contract.version, contractNumber: contract.contractNumber, packageCode: contract.packageCode, packageName: contract.packageName, packageVersion: contract.packageVersion, loanType: contract.loanType, termMonths: contract.termMonths })).digest('hex');
  }

  private async customerOrThrow(customerId: string): Promise<CustomerRecord> {
    const customer = await this.prisma.customer.findUnique({ where: { id: customerId }, include: { assignments: { where: { endedAt: null } } } });
    if (!customer || customer.deletedAt) throw new NotFoundException({ code: 'CUSTOMER_NOT_FOUND' });
    return customer;
  }

  private async loanProductOrThrow(productId: string) {
    const product = await this.prisma.loanProduct.findUnique({
      where: { id: productId },
      include: { branch: { select: { id: true, code: true, name: true } } },
    });
    if (!product || product.deletedAt) throw new NotFoundException({ code: 'LOAN_PRODUCT_NOT_FOUND' });
    return product;
  }

  private async canReadLoanProduct(actor: ActorContext, product: { branchId: string | null; createdById: string | null }) {
    if (!product.branchId) {
      return this.access.hasPermission(actor.id, 'loan-products.read');
    }
    return this.access.hasResourceAccess(actor.id, 'loan-products.read', undefined, {
      ownerId: product.createdById,
      branchId: product.branchId,
    });
  }

  private async assertLoanProductAccess(
    actor: ActorContext,
    permission: string,
    product: { branchId: string | null; createdById: string | null },
    write = false,
  ) {
    if (!product.branchId) {
      if (write) {
        await this.access.assertPermission(actor.id, permission, AccessScope.ALL);
      } else {
        await this.access.assertPermission(actor.id, permission);
      }
      return;
    }
    if (write) {
      await this.assertBranchManagePermission(actor, permission, product.branchId);
      return;
    }
    await this.access.assertResourceAccess(actor.id, permission, undefined, {
      ownerId: product.createdById,
      branchId: product.branchId,
    });
  }

  private serializeLoanProduct(product: {
    id: string;
    branchId: string | null;
    branch: { id: string; code: string; name: string } | null;
    code: string;
    name: string;
    loanType: string;
    source: string;
    description: string | null;
    sourceUrl: string | null;
    thumbnailUrl: string | null;
    minTermMonths: number;
    maxTermMonths: number;
    minAmount: Prisma.Decimal | null;
    maxAmount: Prisma.Decimal | null;
    annualInterestRate: Prisma.Decimal;
    status: LoanProductStatus;
    currentFormulaVersion: number;
    createdAt: Date;
    updatedAt: Date;
  }) {
    return {
      id: product.id,
      branchId: product.branchId,
      branch: product.branch,
      code: product.code,
      name: product.name,
      loanType: product.loanType,
      source: product.source,
      description: product.description,
      sourceUrl: product.sourceUrl,
      thumbnailUrl: product.thumbnailUrl,
      minTermMonths: product.minTermMonths,
      maxTermMonths: product.maxTermMonths,
      minAmount: product.minAmount?.toFixed(2) ?? null,
      maxAmount: product.maxAmount?.toFixed(2) ?? null,
      annualInterestRate: product.annualInterestRate.toFixed(4),
      status: product.status,
      currentFormulaVersion: product.currentFormulaVersion,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
    };
  }

  private async removeDocumentAfterFailedWrite(storageKey: string, originalError: unknown): Promise<void> {
    try {
      await this.documentStorage.remove(storageKey);
    } catch (cleanupError) {
      throw new AggregateError(
        [originalError, cleanupError],
        'Contract document persistence failed and the uploaded object could not be removed',
      );
    }
  }

  private async isEmployeeCustomerReadScoped(actor: ActorContext): Promise<boolean> {
    if (actor.type !== 'STAFF') return false;
    if (typeof this.access.effectivePermissions !== 'function') return false;
    const access = await this.access.effectivePermissions(actor.id);
    const isSupervisor = access.roles.some(({ key }) => ['ADMIN', 'OPERATOR', 'MANAGE'].includes(key));
    const hasGlobalRead = access.permissions.some(({ key, scopes }) =>
      key === 'customers.read' && scopes.includes(AccessScope.ALL),
    );
    return !isSupervisor && !hasGlobalRead;
  }

  private async setAssignedCustomerStatus(
    tx: Prisma.TransactionClient,
    actor: ActorContext,
    customer: { id: string; branchId: string; status: string },
    request?: ActorRequest,
  ) {
    const canonicalAssignedStatus = typeof tx.customerStatusDefinition.findUnique === 'function'
      ? await tx.customerStatusDefinition.findUnique({
        where: { code: 'ASSIGNED' },
        select: { code: true, isActive: true, name: true },
      })
      : null;
    const assignedStatus = canonicalAssignedStatus?.isActive
      ? canonicalAssignedStatus
      : typeof tx.customerStatusDefinition.findFirst === 'function'
        ? await tx.customerStatusDefinition.findFirst({
          where: { name: { equals: 'Phân công', mode: 'insensitive' }, isActive: true },
          orderBy: [{ isSystem: 'asc' }, { sortOrder: 'asc' }],
          select: { code: true },
        })
        : null;
    const assignedStatusCode = assignedStatus?.code ?? 'ASSIGNED';
    if (customer.status === assignedStatusCode) return;
    const reason = 'Tự động chuyển trạng thái khi phân công khách hàng.';
    await tx.customer.update({ where: { id: customer.id }, data: { status: assignedStatusCode } });
    await tx.customerStatusHistory.create({
      data: {
        customerId: customer.id,
        fromStatus: customer.status,
        toStatus: assignedStatusCode,
        reason,
        changedById: actor.id,
      },
    });
    await this.audit.write(tx, {
      actor,
      action: 'customer.status.auto_assigned',
      targetType: 'customer',
      targetId: customer.id,
      branchId: customer.branchId,
      reason,
      beforeState: { status: customer.status },
      afterState: { status: assignedStatusCode },
      requestId: requestId(request),
    });
  }

  private async assertCustomerRead(actor: ActorContext, customer: CustomerRecord) {
    await this.assertCustomerAccess(actor, 'customers.read', customer);
  }

  private async canAccessCustomer(
    actor: ActorContext,
    permission: string,
    customer: CustomerAccessRecord,
  ): Promise<boolean> {
    return this.access.hasResourceAccess(actor.id, permission, undefined, this.customerResource(customer));
  }

  private async assertCustomerAccess(actor: ActorContext, permission: string, customer: CustomerRecord) {
    this.assertStaff(actor);
    if (permission === 'customers.read'
      && await this.isEmployeeCustomerReadScoped(actor)
      && customer.assignments[0]?.adviserId !== actor.id) {
      throw new ForbiddenException({ code: 'RESOURCE_SCOPE_DENIED' });
    }
    if (!permission.endsWith('.read') && await this.access.hasManagedBranches(actor.id) && !(await this.access.hasPermission(actor.id, permission, AccessScope.ALL)) &&
      !(await this.access.isBranchManager(actor.id, customer.branchId))) {
      throw new ForbiddenException({ code: 'BRANCH_MANAGER_WRITE_DIRECT_BRANCH_ONLY' });
    }
    await this.access.assertResourceAccess(actor.id, permission, undefined, this.customerResource(customer));
  }

  private async canReadLoanRequest(
    actor: ActorContext,
    customer: CustomerAccessRecord,
  ): Promise<boolean> {
    return this.canAccessCustomer(actor, 'loan-requests.read', customer);
  }

  private async canReadContract(actor: ActorContext, customer: CustomerAccessRecord): Promise<boolean> {
    return this.canAccessCustomer(actor, 'loan-contracts.read', customer);
  }

  private customerResource(customer: CustomerAccessRecord) {
    return { ownerId: customer.createdById, assigneeId: customer.assignments[0]?.adviserId ?? null, branchId: customer.branchId };
  }

  private assertStaff(actor: ActorContext) {
    if (actor.type !== 'STAFF') throw new ForbiddenException({ code: 'STAFF_PERMISSION_REQUIRED' });
  }

  private async assertCustomerStatusAdmin(actor: ActorContext) {
    this.assertStaff(actor);
    const adminGrant = await this.prisma.userRoleGrant.findFirst({
      where: {
        userId: actor.id,
        branchId: null,
        role: { key: { in: ['ADMIN', 'OPERATOR'] } },
        user: { status: 'ACTIVE', deletedAt: null },
      },
      select: { id: true },
    });
    if (!adminGrant) throw new ForbiddenException({ code: 'CUSTOMER_STATUS_ADMIN_REQUIRED' });
  }

  private async assertCustomerDeleteAdmin(actor: ActorContext) {
    this.assertStaff(actor);
    const adminGrant = await this.prisma.userRoleGrant.findFirst({
      where: {
        userId: actor.id,
        branchId: null,
        role: { key: { in: ['ADMIN', 'OPERATOR'] } },
        user: { status: 'ACTIVE', deletedAt: null },
      },
      select: { id: true },
    });
    if (!adminGrant) throw new ForbiddenException({ code: 'CUSTOMER_DELETE_ADMIN_REQUIRED' });
  }

  private async assertContractDocumentAdmin(actor: ActorContext) {
    if (!(await this.isGlobalContractDocumentAdmin(actor))) {
      throw new ForbiddenException({ code: 'CONTRACT_DOCUMENT_ADMIN_REQUIRED' });
    }
  }

  private async isGlobalContractDocumentAdmin(actor: ActorContext) {
    const adminGrant = await this.prisma.userRoleGrant.findFirst({
      where: {
        userId: actor.id,
        branchId: null,
        role: { key: { in: ['ADMIN', 'OPERATOR'] } },
        user: { status: 'ACTIVE', deletedAt: null },
      },
      select: { id: true },
    });
    return Boolean(adminGrant);
  }

  private customerStatusCodeBase(name: string) {
    return name
      .replace(/Đ/g, 'D')
      .replace(/đ/g, 'd')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 64) || 'STATUS';
  }

  private async assertBranchManagePermission(actor: ActorContext, permission: string, branchId: string) {
    if (await this.access.hasPermission(actor.id, permission, AccessScope.ALL)) return;
    if (await this.access.hasManagedBranches(actor.id) && !(await this.access.isBranchManager(actor.id, branchId))) {
      throw new ForbiddenException({ code: 'BRANCH_MANAGER_WRITE_DIRECT_BRANCH_ONLY' });
    }
    await this.access.assertPermission(actor.id, permission, AccessScope.BRANCH, branchId);
  }

  private async assertBranchExists(branchId: string) {
    if (!await this.prisma.branch.findFirst({ where: { id: branchId, status: 'ACTIVE' }, select: { id: true } })) {
      throw new NotFoundException({ code: 'BRANCH_NOT_FOUND' });
    }
  }

  private async assertActiveAdviser(adviserId: string, branchIds: string[], actorId: string) {
    const [adviser, globalAdministratorGrant] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: adviserId },
        include: { roleGrants: { where: { role: { key: { in: ['ADVISING', 'MANAGE', 'ADMIN', 'OPERATOR'] } } }, select: { branchId: true, role: { select: { key: true } } } } },
      }),
      this.prisma.userRoleGrant.findFirst({
        where: {
          userId: actorId,
          branchId: null,
          role: { key: { in: ['ADMIN', 'OPERATOR'] } },
          user: { status: 'ACTIVE', deletedAt: null },
        },
        select: { id: true },
      }),
    ]);
    if (!adviser || adviser.status !== 'ACTIVE' || adviser.deletedAt || adviser.roleGrants.length === 0) {
      throw new BadRequestException({ code: 'ADVISER_NOT_ACTIVE' });
    }
    const branches = await this.prisma.branch.findMany({ select: { id: true, parentId: true } });
    const branchById = new Map(branches.map((branch) => [branch.id, branch]));
    const hasGlobalManagementRole = adviser.roleGrants.some(({ branchId, role }) =>
      branchId === null && ['ADMIN', 'OPERATOR'].includes(role.key),
    );
    const adviserBranchIds = new Set(adviser.roleGrants.flatMap(({ branchId }) => branchId ? [branchId] : []));
    const canServeEveryBranch = adviserId === actorId || Boolean(globalAdministratorGrant) || hasGlobalManagementRole || branchIds.every((branchId) => {
      const visited = new Set<string>();
      let currentBranchId: string | null = branchId;
      while (currentBranchId && !visited.has(currentBranchId)) {
        if (adviserBranchIds.has(currentBranchId)) return true;
        visited.add(currentBranchId);
        currentBranchId = branchById.get(currentBranchId)?.parentId ?? null;
      }
      return false;
    });
    if (!canServeEveryBranch) throw new BadRequestException({ code: 'ADVISER_BRANCH_MISMATCH' });
  }

  private async syncDuplicateCandidates(tx: Prisma.TransactionClient, customer: CustomerRecord) {
    const matches = await tx.customer.findMany({
      where: {
        id: { not: customer.id },
        deletedAt: null,
        OR: [
          { phoneNormalized: customer.phoneNormalized },
          ...(customer.emailNormalized ? [{ emailNormalized: customer.emailNormalized }] : []),
          ...(customer.dateOfBirth ? [{ normalizedName: customer.normalizedName, dateOfBirth: customer.dateOfBirth }] : []),
        ],
      },
      select: { id: true, phoneNormalized: true, emailNormalized: true, normalizedName: true, dateOfBirth: true },
    });
    const matchedIds = new Set(matches.map((match) => match.id));
    const previousPairs = await tx.duplicateCandidate.findMany({
      where: { OR: [{ customerId: customer.id }, { candidateCustomerId: customer.id }] },
      select: { id: true, customerId: true, candidateCustomerId: true },
    });
    for (const pair of previousPairs) {
      const otherId = pair.customerId === customer.id ? pair.candidateCustomerId : pair.customerId;
      if (!matchedIds.has(otherId)) {
        await tx.duplicateCandidate.update({ where: { id: pair.id }, data: { isCurrent: false } });
      }
    }
    for (const match of matches) {
      const matchReasons = [
        ...(match.phoneNormalized === customer.phoneNormalized ? ['PHONE'] : []),
        ...(customer.emailNormalized && match.emailNormalized === customer.emailNormalized ? ['EMAIL'] : []),
        ...(customer.dateOfBirth && match.dateOfBirth?.getTime() === customer.dateOfBirth.getTime() && match.normalizedName === customer.normalizedName ? ['NAME_AND_DATE_OF_BIRTH'] : []),
      ];
      await tx.duplicateCandidate.upsert({
        where: { customerId_candidateCustomerId: { customerId: customer.id, candidateCustomerId: match.id } },
        create: { customerId: customer.id, candidateCustomerId: match.id, matchReasons },
        update: { matchReasons, isCurrent: true },
      });
      await tx.duplicateCandidate.upsert({
        where: { customerId_candidateCustomerId: { customerId: match.id, candidateCustomerId: customer.id } },
        create: { customerId: match.id, candidateCustomerId: customer.id, matchReasons },
        update: { matchReasons, isCurrent: true },
      });
    }
  }

  private serializeCustomer(customer: CustomerRecord, includeProfileFields = false, branchName?: string) {
    return {
      id: customer.id, fullName: customer.fullName, dateOfBirth: customer.dateOfBirth, phone: customer.phone, email: customer.email,
      provenance: customer.provenance, verificationStatus: customer.verificationStatus, status: customer.status, branchId: customer.branchId,
      ...(branchName ? { branchName } : {}),
      ...(includeProfileFields ? {
        cccd: customer.cccd,
        address: customer.address,
        placeOfOrigin: customer.placeOfOrigin,
        sex: customer.sex,
        placeOfIssue: customer.placeOfIssue,
      } : {}),
      primaryAdviserId: customer.assignments[0]?.adviserId ?? null,
      primaryAssignedAt: customer.assignments[0]?.assignedAt ?? null,
      createdAt: customer.createdAt, updatedAt: customer.updatedAt,
    };
  }

  private serializeLoanRequest(row: { id: string; customerId: string | null; branchId: string; productId: string | null; requestedAmount: Prisma.Decimal | null; requestedTermMonths: number | null; source: LoanRequestSource; topic: string; notes: string | null; status: string; createdAt: Date; updatedAt: Date }) {
    return {
      id: row.id,
      customerId: row.customerId,
      branchId: row.branchId,
      productId: row.productId,
      requestedAmount: row.requestedAmount?.toFixed(2) ?? null,
      requestedTermMonths: row.requestedTermMonths,
      source: row.source,
      topic: row.topic,
      notes: row.notes,
      status: row.status,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private serializeContract(row: { id: string; customerId: string; branchId: string; contractNumber: string; contractType?: string; packageCode: string | null; packageName: string; packageVersion: string | null; loanType: string | null; termMonths: number | null; paymentMethod?: string | null; principalGraceMonths?: number | null; version: number; loanAmount?: Prisma.Decimal | null; annualInterestRate?: Prisma.Decimal | null; interestAmount?: Prisma.Decimal | null; monthlyPayment?: Prisma.Decimal | null; formulaSnapshot?: Prisma.JsonValue | null; notes?: string | null; customFields?: Prisma.JsonValue | null; status: string; approvedAt?: Date | null; completedAt?: Date | null; createdAt: Date }) {
    const allowed = {
      id: row.id,
      customerId: row.customerId,
      contractNumber: row.contractNumber,
      contractType: row.contractType ?? 'UNCLASSIFIED',
      packageCode: row.packageCode,
      packageName: row.packageName,
      packageVersion: row.packageVersion,
      loanType: row.loanType,
      termMonths: row.termMonths,
      paymentMethod: row.paymentMethod ?? null,
      principalGraceMonths: row.principalGraceMonths ?? null,
      loanAmount: row.loanAmount?.toFixed(2) ?? null,
      annualInterestRate: row.annualInterestRate?.toFixed(4) ?? null,
      interestAmount: row.interestAmount?.toFixed(2) ?? null,
      monthlyPayment: row.monthlyPayment?.toFixed(2) ?? null,
      notes: row.notes ?? null,
      customFields: Array.isArray(row.customFields) ? row.customFields : [],
      version: row.version,
      status: row.status,
      approvedAt: row.approvedAt ?? null,
      completedAt: row.completedAt ?? null,
      createdAt: row.createdAt,
    };
    return { ...allowed, branchId: row.branchId, loanProduct: this.serializeContractProduct(row.formulaSnapshot) };
  }

  private serializeContractProduct(snapshot: Prisma.JsonValue | null | undefined) {
    if (typeof snapshot !== 'object' || snapshot === null || Array.isArray(snapshot)) return null;
    const product = snapshot.product;
    if (typeof product !== 'object' || product === null || Array.isArray(product)) return null;
    const stringValue = (value: Prisma.JsonValue | undefined) => typeof value === 'string' ? value : null;
    const numberValue = (value: Prisma.JsonValue | undefined) => typeof value === 'number' ? value : null;
    return {
      code: stringValue(product.code),
      name: stringValue(product.name),
      loanType: stringValue(product.loanType),
      source: stringValue(product.source),
      description: stringValue(product.description),
      minAmount: stringValue(product.minAmount),
      maxAmount: stringValue(product.maxAmount),
      minTermMonths: numberValue(product.minTermMonths),
      maxTermMonths: numberValue(product.maxTermMonths),
      annualInterestRate: stringValue(product.annualInterestRate),
    };
  }

  private customerAuditState(customer: CustomerRecord) {
    return { fullName: customer.fullName, phone: customer.phone, email: customer.email, dateOfBirth: customer.dateOfBirth?.toISOString().slice(0, 10) ?? null, provenance: customer.provenance, verificationStatus: customer.verificationStatus };
  }
}
