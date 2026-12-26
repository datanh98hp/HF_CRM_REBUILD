import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  AccessScope,
  BranchStatus,
  FileScanStatus,
  PlanStatus,
  Prisma,
  TaskStatus,
  TaskVerificationStatus,
} from '../generated/prisma/client.js';
import { createHash, randomUUID } from 'node:crypto';
import { basename, extname } from 'node:path';
import { AccessControlService } from '../access-control/access-control.service.js';
import { ActorContext, ActorRequest } from '../common/actor-context.js';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../database/prisma.service.js';
import {
  TASK_EVIDENCE_MAX_FILE_BYTES,
  TASK_EVIDENCE_MAX_FILE_COUNT,
  TASK_EVIDENCE_MAX_TOTAL_BYTES,
  TASK_EVIDENCE_RETENTION_DAYS,
} from './task-evidence.constants.js';
import { TaskEvidenceStorageService } from './task-evidence-storage.service.js';
import { CreateTaskDto, KpiQueryDto, SubmitTaskResultDto, UpdateTaskDto, VerifyTaskResultDto } from './tasks.dto.js';
import { KpiPeriodType } from './plans.dto.js';

export type TaskEvidenceUploadFile = {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
};

type PreparedTaskEvidenceFile = {
  originalName: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  buffer: Buffer;
};

const TASK_EVIDENCE_MIME_TYPES: Record<string, string> = {
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
};

function requestId(request?: ActorRequest): string | null {
  const value = request?.headers['x-request-id'];
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

function prepareTaskEvidenceFiles(files: TaskEvidenceUploadFile[]): PreparedTaskEvidenceFile[] {
  if (files.length > TASK_EVIDENCE_MAX_FILE_COUNT) {
    throw new BadRequestException({ code: 'TASK_EVIDENCE_FILE_COUNT_INVALID' });
  }

  const prepared = files.map((file) => {
    if (!Buffer.isBuffer(file.buffer) || file.buffer.length === 0 ||
      file.size !== file.buffer.length || file.size > TASK_EVIDENCE_MAX_FILE_BYTES) {
      throw new BadRequestException({ code: 'TASK_EVIDENCE_FILE_SIZE_INVALID' });
    }

    const originalName = basename(file.originalname.replace(/\\/g, '/'))
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .trim();
    const extension = extname(originalName).toLowerCase();
    const mimeType = TASK_EVIDENCE_MIME_TYPES[extension];
    if (!originalName || originalName.length > 255 || !mimeType ||
      (file.mimetype && file.mimetype !== 'application/octet-stream' && file.mimetype !== mimeType)) {
      throw new BadRequestException({ code: 'TASK_EVIDENCE_FILE_TYPE_INVALID' });
    }

    const signatureIsValid = extension === '.pdf'
      ? file.buffer.subarray(0, 5).toString('ascii') === '%PDF-'
      : extension === '.png'
        ? file.buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
        : file.buffer[0] === 0xff && file.buffer[1] === 0xd8 && file.buffer[2] === 0xff;
    if (!signatureIsValid) {
      throw new BadRequestException({ code: 'TASK_EVIDENCE_FILE_CONTENT_INVALID' });
    }

    return {
      originalName,
      extension,
      mimeType,
      sizeBytes: file.size,
      buffer: file.buffer,
    };
  });

  if (prepared.reduce((total, file) => total + file.sizeBytes, 0) > TASK_EVIDENCE_MAX_TOTAL_BYTES) {
    throw new BadRequestException({ code: 'TASK_EVIDENCE_TOTAL_SIZE_INVALID' });
  }
  return prepared;
}

const taskInclude = {
  metric: { select: { id: true, name: true, unit: true } },
  branch: { select: { id: true, code: true, name: true } },
  createdBy: { select: { id: true, username: true, displayName: true } },
  assignments: {
    orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }],
    include: {
      assignee: { select: { id: true, username: true, displayName: true } },
      results: {
        orderBy: { revision: 'desc' as const },
        include: {
          submittedBy: { select: { id: true, username: true, displayName: true } },
          verification: {
            include: { verifier: { select: { id: true, username: true, displayName: true } } },
          },
          evidenceFiles: {
            where: { file: { is: { deletedAt: null } } },
            orderBy: { createdAt: 'asc' as const },
            include: {
              file: {
                select: {
                  id: true,
                  originalName: true,
                  mimeType: true,
                  sizeBytes: true,
                  scanStatus: true,
                  scannedAt: true,
                  expiresAt: true,
                  legalHold: true,
                  deletedAt: true,
                },
              },
            },
          },
        },
      },
    },
  },
};

const resultEvidenceInclude = {
  evidenceFiles: {
    where: { file: { is: { deletedAt: null } } },
    orderBy: { createdAt: 'asc' as const },
    include: {
      file: {
        select: {
          id: true,
          originalName: true,
          mimeType: true,
          sizeBytes: true,
          scanStatus: true,
          scannedAt: true,
          expiresAt: true,
          legalHold: true,
          deletedAt: true,
        },
      },
    },
  },
};

function serializeAssignment<T extends {
  target: Prisma.Decimal | null;
  results: Array<{
    reportedValue: Prisma.Decimal;
    verification: { status: TaskVerificationStatus } | null;
  }>;
}>(task: {
  id: string;
  planId: string;
  metricId: string;
  branchId: string;
  title: string;
  description: string | null;
  dueAt: Date | null;
  createdAt: Date;
  metric: { id: string; name: string; unit: string };
  branch: { id: string; code: string; name: string };
  createdBy: { id: string; username: string; displayName: string };
}, assignment: T & {
  id: string;
  status: TaskStatus;
  updatedAt: Date;
  assignee: { id: string; username: string; displayName: string };
}) {
  return {
    id: assignment.id,
    taskId: task.id,
    planId: task.planId,
    metricId: task.metricId,
    branchId: task.branchId,
    title: task.title,
    description: task.description,
    status: assignment.status,
    target: assignment.target?.toNumber() ?? null,
    dueAt: task.dueAt,
    createdAt: task.createdAt,
    updatedAt: assignment.updatedAt,
    metric: task.metric,
    branch: task.branch,
    assignee: assignment.assignee,
    createdBy: task.createdBy,
    results: assignment.results.map((result) => ({
      ...result,
      reportedValue: result.reportedValue.toNumber(),
      verificationStatus: result.verification?.status ??
        TaskVerificationStatus.PENDING_VERIFICATION,
    })),
  };
}

const KPI_TIME_ZONE_OFFSET_MS = 7 * 60 * 60 * 1000;

function planPeriodEndExclusive(periodEnd: Date): Date {
  return new Date(Date.UTC(
    periodEnd.getUTCFullYear(),
    periodEnd.getUTCMonth(),
    periodEnd.getUTCDate() + 1,
  ));
}

function taskEvidenceExpiresAt(periodEnd: Date): Date {
  const expiresAt = planPeriodEndExclusive(periodEnd);
  expiresAt.setUTCDate(expiresAt.getUTCDate() + TASK_EVIDENCE_RETENTION_DAYS);
  return expiresAt;
}

function kpiPeriodBounds(
  query: KpiQueryDto,
  planStart: Date,
  planEnd: Date,
): { start: Date; end: Date } {
  const planEndExclusive = planPeriodEndExclusive(planEnd);
  if (query.periodType === KpiPeriodType.PLAN) {
    return { start: planStart, end: planEndExclusive };
  }

  const date = query.date ?? new Date(Date.now() + KPI_TIME_ZONE_OFFSET_MS).toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new BadRequestException({ code: 'KPI_PERIOD_DATE_INVALID' });
  }
  const [year, month, day] = date.split('-').map(Number);
  const parsedDate = new Date(Date.UTC(year, month - 1, day));
  if (parsedDate.toISOString().slice(0, 10) !== date) {
    throw new BadRequestException({ code: 'KPI_PERIOD_DATE_INVALID' });
  }

  let firstMonth = 1;
  let monthCount = 12;
  if (query.periodType === KpiPeriodType.MONTH) {
    firstMonth = month;
    monthCount = 1;
  } else if (query.periodType === KpiPeriodType.QUARTER) {
    firstMonth = Math.floor((month - 1) / 3) * 3 + 1;
    monthCount = 3;
  }
  const start = new Date(Date.UTC(year, firstMonth - 1, 1) - KPI_TIME_ZONE_OFFSET_MS);
  const end = new Date(Date.UTC(year, firstMonth - 1 + monthCount, 1) - KPI_TIME_ZONE_OFFSET_MS);
  const periodStart = start > planStart ? start : planStart;
  const periodEnd = end < planEndExclusive ? end : planEndExclusive;
  return {
    start: periodStart,
    end: periodEnd > periodStart ? periodEnd : periodStart,
  };
}

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessControlService,
    private readonly audit: AuditService,
    private readonly evidenceStorage: TaskEvidenceStorageService,
  ) {}

  async list(actor: ActorContext, planId: string) {
    this.assertStaff(actor);
    const plan = await this.prisma.plan.findFirst({
      where: { id: planId, deletedAt: null },
      select: { id: true },
    });
    if (!plan) throw new NotFoundException({ code: 'PLAN_NOT_FOUND' });

    const tasks = await this.prisma.task.findMany({
      where: { planId, deletedAt: null },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: taskInclude,
    });
    const visible = [];
    const seenAssignments = new Set<string>();
    for (const task of tasks) {
      for (const assignment of task.assignments) {
        const assignmentKey = `${task.id}:${assignment.assigneeId}`;
        if (seenAssignments.has(assignmentKey)) continue;
        if (await this.access.hasResourceAccess(actor.id, 'tasks.read', undefined, {
          assigneeId: assignment.assigneeId,
          branchId: task.branchId,
        })) {
          seenAssignments.add(assignmentKey);
          visible.push(serializeAssignment(task, assignment));
        }
      }
    }
    return visible;
  }

  async context(actor: ActorContext, taskOrAssignmentId: string) {
    this.assertStaff(actor);
    const task = await this.prisma.task.findFirst({
      where: {
        deletedAt: null,
        plan: { is: { deletedAt: null } },
        OR: [
          { id: taskOrAssignmentId },
          { assignments: { some: { id: taskOrAssignmentId } } },
          { results: { some: { id: taskOrAssignmentId } } },
          { results: { some: { evidenceFiles: { some: { fileId: taskOrAssignmentId } } } } },
        ],
      },
      select: {
        id: true,
        planId: true,
        branchId: true,
        assignments: { select: { id: true, assigneeId: true } },
        results: {
          where: {
            OR: [
              { id: taskOrAssignmentId },
              { evidenceFiles: { some: { fileId: taskOrAssignmentId } } },
            ],
          },
          select: { assignmentId: true },
        },
      },
    });
    if (!task) throw new NotFoundException({ code: 'TASK_NOT_FOUND' });

    const targetAssignmentIds = new Set(task.results.map(({ assignmentId }) => assignmentId));
    const candidates = task.assignments.filter(({ id }) =>
      id === taskOrAssignmentId || targetAssignmentIds.has(id),
    );
    for (const assignment of candidates.length ? candidates : task.assignments) {
      if (await this.access.hasResourceAccess(actor.id, 'tasks.read', undefined, {
        assigneeId: assignment.assigneeId,
        branchId: task.branchId,
      })) {
        return { planId: task.planId, taskId: task.id, assignmentId: assignment.id };
      }
    }

    throw new ForbiddenException({ code: 'TASK_ACCESS_DENIED' });
  }

  async calendar(actor: ActorContext) {
    this.assertStaff(actor);
    const tasks = await this.prisma.task.findMany({
      where: {
        deletedAt: null,
        dueAt: { not: null },
        plan: { is: { deletedAt: null } },
      },
      orderBy: [{ dueAt: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        planId: true,
        title: true,
        dueAt: true,
        branchId: true,
        branch: { select: { name: true } },
        plan: { select: { name: true } },
        assignments: {
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            assigneeId: true,
            status: true,
            assignee: { select: { displayName: true } },
            results: {
              orderBy: { revision: 'desc' },
              take: 1,
              select: {
                verification: { select: { status: true } },
              },
            },
          },
        },
      },
    });
    const visible = [];
    const seenAssignments = new Set<string>();
    for (const task of tasks) {
      for (const assignment of task.assignments) {
        const assignmentKey = `${task.id}:${assignment.assigneeId}`;
        if (seenAssignments.has(assignmentKey)) continue;
        if (!await this.access.hasResourceAccess(actor.id, 'tasks.read', undefined, {
          assigneeId: assignment.assigneeId,
          branchId: task.branchId,
        })) continue;
        seenAssignments.add(assignmentKey);
        visible.push({
          id: assignment.id,
          planId: task.planId,
          planName: task.plan.name,
          title: task.title,
          status: assignment.status,
          dueAt: task.dueAt?.toISOString() ?? null,
          branch: task.branch,
          assignee: assignment.assignee,
          verificationStatus: assignment.results[0]?.verification?.status
            ?? (assignment.status === TaskStatus.COMPLETED
              ? TaskVerificationStatus.VERIFIED
              : assignment.results.length ? TaskVerificationStatus.PENDING_VERIFICATION : 'NOT_SUBMITTED'),
        });
      }
    }
    return visible;
  }

  async create(
    actor: ActorContext,
    planId: string,
    dto: CreateTaskDto,
    request?: ActorRequest,
  ) {
    this.assertStaff(actor);
    const assigneeIds = [...new Set(dto.assigneeIds)];
    if (!assigneeIds.length) {
      throw new BadRequestException({ code: 'TASK_ASSIGNEES_OUTSIDE_BRANCH' });
    }
    const plan = await this.prisma.plan.findFirst({
      where: { id: planId, deletedAt: null },
      include: {
        branches: { select: { branchId: true, branch: { select: { status: true } } } },
        metrics: { select: { id: true, name: true, unit: true } },
      },
    });
    if (!plan) throw new NotFoundException({ code: 'PLAN_NOT_FOUND' });
    if (plan.status !== PlanStatus.ACTIVE) {
      throw new ConflictException({ code: 'TASK_PLAN_NOT_ACTIVE' });
    }
    const metric = plan.metrics.find(({ id }) => id === dto.metricId);
    if (!metric) throw new BadRequestException({ code: 'TASK_METRIC_NOT_IN_PLAN' });
    const planBranch = plan.branches.find(({ branchId }) => branchId === dto.branchId);
    if (!planBranch) throw new BadRequestException({ code: 'TASK_BRANCH_NOT_IN_PLAN' });
    if (planBranch.branch.status !== BranchStatus.ACTIVE) {
      throw new ConflictException({ code: 'TASK_BRANCH_INACTIVE' });
    }
    await this.access.assertResourceAccess(
      actor.id,
      'tasks.manage',
      undefined,
      { branchId: dto.branchId },
    );

    const assignees = await this.prisma.user.findMany({
      where: {
        id: { in: assigneeIds },
        status: 'ACTIVE',
        roleGrants: {
          some: {
            branchId: dto.branchId,
          },
        },
      },
      select: { id: true },
    });
    if (assignees.length !== assigneeIds.length) {
      throw new BadRequestException({ code: 'TASK_ASSIGNEES_OUTSIDE_BRANCH' });
    }
    const dueAt = dto.dueAt ? new Date(dto.dueAt) : null;
    if (dueAt && (dueAt < plan.periodStart || dueAt >= planPeriodEndExclusive(plan.periodEnd))) {
      throw new BadRequestException({ code: 'TASK_DUE_DATE_OUTSIDE_PLAN_PERIOD' });
    }

    const task = await this.prisma.$transaction(async (tx) => {
      const created = await tx.task.create({
        data: {
          planId,
          metricId: metric.id,
          branchId: dto.branchId,
          title: dto.title.trim(),
          description: dto.description?.trim() || null,
          createdById: actor.id,
          assigneeId: null,
          dueAt,
        },
      });
      await tx.taskAssignment.createMany({
        data: assigneeIds.map((assigneeId) => ({
          taskId: created.id,
          assigneeId,
          target: new Prisma.Decimal(dto.target),
        })),
      });
      await this.audit.write(tx, {
        actor,
        action: 'task.created',
        targetType: 'task',
        targetId: created.id,
        branchId: created.branchId,
        afterState: {
          planId,
          metricId: metric.id,
          assigneeIds,
          targetPerAssignee: dto.target,
          dueAt: dueAt?.toISOString() ?? null,
        },
        requestId: requestId(request),
      });
      return tx.task.findUniqueOrThrow({
        where: { id: created.id },
        include: taskInclude,
      });
    });
    return task.assignments.map((assignment) => serializeAssignment(task, assignment));
  }

  async update(actor: ActorContext, taskId: string, dto: UpdateTaskDto, request?: ActorRequest) {
    this.assertStaff(actor);
    if (!Object.keys(dto).length) throw new BadRequestException({ code: 'TASK_UPDATE_EMPTY' });
    const current = await this.prisma.task.findFirst({
      where: { id: taskId, deletedAt: null, plan: { is: { deletedAt: null } } },
      include: {
        plan: { select: { periodStart: true, periodEnd: true, status: true } },
        assignments: { include: { results: { select: { id: true }, take: 1 } } },
      },
    });
    if (!current) throw new NotFoundException({ code: 'TASK_NOT_FOUND' });

    const isCreator = current.createdById === actor.id;
    const isAdmin = await this.isGlobalAdmin(actor.id);
    if (!isCreator && !isAdmin) {
      await this.access.assertResourceAccess(actor.id, 'tasks.manage', undefined, {
        ownerId: current.createdById,
        assigneeId: actor.id,
        branchId: current.branchId,
      });
    }
    const isChangingAssignments = dto.assigneeIds !== undefined || dto.target !== undefined;
    if (isChangingAssignments && !isCreator && !isAdmin) {
      throw new ForbiddenException({ code: 'TASK_ASSIGNMENT_EDIT_REQUIRES_CREATOR_OR_ADMIN' });
    }
    let addedAssigneeIds: string[] = [];
    let removedAssignmentIds: string[] = [];
    let finalAssigneeIds = current.assignments.map(({ assigneeId }) => assigneeId);
    if (dto.assigneeIds !== undefined) {
      const activeEligible = await this.prisma.user.findMany({
        where: {
          status: 'ACTIVE',
          roleGrants: { some: { branchId: current.branchId, role: { key: { not: 'CUSTOMER' } } } },
        },
        select: { id: true },
      });
      const allowedIds = new Set([
        ...current.assignments.map(({ assigneeId }) => assigneeId),
        ...activeEligible.map(({ id }) => id),
      ]);
      if (dto.assigneeIds.some((id) => !allowedIds.has(id))) {
        throw new BadRequestException({ code: 'TASK_ASSIGNEES_OUTSIDE_BRANCH' });
      }
      const requestedIds = new Set(dto.assigneeIds);
      const removed = current.assignments.filter(({ assigneeId }) => !requestedIds.has(assigneeId));
      if (removed.some((assignment) => assignment.results.length > 0)) {
        throw new ConflictException({ code: 'TASK_ASSIGNEE_HAS_RESULTS' });
      }
      finalAssigneeIds = dto.assigneeIds;
      addedAssigneeIds = dto.assigneeIds.filter((id) => !current.assignments.some((item) => item.assigneeId === id));
      removedAssignmentIds = removed.map(({ id }) => id);
    }
    if (addedAssigneeIds.length && dto.target === undefined && !current.assignments[0]?.target) {
      throw new BadRequestException({ code: 'TASK_TARGET_REQUIRED_FOR_NEW_ASSIGNEE' });
    }
    const dueAt = dto.dueAt === undefined
      ? current.dueAt
      : dto.dueAt === null || dto.dueAt === '' ? null : new Date(dto.dueAt);
    if (dueAt && (dueAt < current.plan.periodStart || dueAt >= planPeriodEndExclusive(current.plan.periodEnd))) {
      throw new BadRequestException({ code: 'TASK_DUE_DATE_OUTSIDE_PLAN_PERIOD' });
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      if (removedAssignmentIds.length) {
        await tx.taskAssignment.deleteMany({ where: { id: { in: removedAssignmentIds } } });
      }
      if (addedAssigneeIds.length) {
        const target = new Prisma.Decimal(dto.target ?? current.assignments[0].target!.toNumber());
        await tx.taskAssignment.createMany({
          data: addedAssigneeIds.map((assigneeId) => ({ taskId, assigneeId, target })),
        });
      }
      if (dto.target !== undefined) {
        await tx.taskAssignment.updateMany({ where: { taskId, assigneeId: { in: finalAssigneeIds } }, data: { target: new Prisma.Decimal(dto.target) } });
      }
      const task = await tx.task.update({
        where: { id: taskId },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
          dueAt,
        },
        include: taskInclude,
      });
      await this.audit.write(tx, {
        actor,
        action: 'task.updated',
        targetType: 'task',
        targetId: taskId,
        branchId: task.branchId,
        beforeState: {
          title: current.title,
          description: current.description, dueAt: current.dueAt?.toISOString() ?? null,
          assignees: current.assignments.map(({ assigneeId, target }) => ({ assigneeId, target: target?.toNumber() ?? null })),
        },
        afterState: {
          title: task.title,
          description: task.description, dueAt: dueAt?.toISOString() ?? null,
          assignees: task.assignments.map(({ assigneeId, target }) => ({ assigneeId, target: target?.toNumber() ?? null })),
        },
        requestId: requestId(request),
      });
      return task;
    });
    const visible = [];
    for (const assignment of updated.assignments) {
      if (await this.access.hasResourceAccess(actor.id, 'tasks.read', undefined, {
        assigneeId: assignment.assigneeId,
        branchId: updated.branchId,
      })) visible.push(serializeAssignment(updated, assignment));
    }
    return visible;
  }

  async editContext(actor: ActorContext, taskId: string) {
    this.assertStaff(actor);
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, deletedAt: null, plan: { is: { deletedAt: null } } },
      include: { assignments: { include: { assignee: { select: { id: true, username: true, displayName: true } } } } },
    });
    if (!task) throw new NotFoundException({ code: 'TASK_NOT_FOUND' });
    if (task.createdById !== actor.id && !(await this.isGlobalAdmin(actor.id))) {
      throw new ForbiddenException({ code: 'TASK_ASSIGNMENT_EDIT_REQUIRES_CREATOR_OR_ADMIN' });
    }
    const eligibleUsers = await this.prisma.user.findMany({
      where: {
        status: 'ACTIVE',
        roleGrants: { some: { branchId: task.branchId, role: { key: { not: 'CUSTOMER' } } } },
      },
      select: { id: true, username: true, displayName: true },
      orderBy: [{ displayName: 'asc' }, { id: 'asc' }],
    });
    const users = new Map(eligibleUsers.map((user) => [user.id, user]));
    for (const assignment of task.assignments) users.set(assignment.assignee.id, assignment.assignee);
    return {
      assigneeIds: task.assignments.map(({ assigneeId }) => assigneeId),
      target: task.assignments[0]?.target?.toNumber() ?? null,
      assignees: [...users.values()],
    };
  }

  async submitResult(
    actor: ActorContext,
    assignmentId: string,
    dto: SubmitTaskResultDto,
    request?: ActorRequest,
    evidenceUploads: TaskEvidenceUploadFile[] = [],
  ) {
    this.assertStaff(actor);
    const preparedEvidence = prepareTaskEvidenceFiles(evidenceUploads);
    const assignment = await this.prisma.taskAssignment.findUnique({
      where: { id: assignmentId },
      include: {
        task: {
          include: {
            plan: { select: { periodStart: true, periodEnd: true, deletedAt: true } },
            metric: { select: { unit: true } },
          },
        },
        results: {
          orderBy: { revision: 'desc' },
          take: 1,
          include: { verification: true },
        },
      },
    });
    const ownedAssignment = assignment ?? await this.prisma.taskAssignment.findFirst({
      where: { taskId: assignmentId, assigneeId: actor.id },
      include: {
        task: {
          include: {
            plan: { select: { periodStart: true, periodEnd: true, deletedAt: true } },
            metric: { select: { unit: true } },
          },
        },
        results: {
          orderBy: { revision: 'desc' },
          take: 1,
          include: { verification: true },
        },
      },
    });
    if (!ownedAssignment || ownedAssignment.task.deletedAt || ownedAssignment.task.plan.deletedAt) {
      throw new NotFoundException({ code: 'TASK_NOT_FOUND' });
    }
    const task = ownedAssignment.task;
    await this.access.assertResourceAccess(actor.id, 'tasks.submit', undefined, {
      assigneeId: ownedAssignment.assigneeId,
      branchId: task.branchId,
    });
    const occurredAt = new Date(dto.occurredAt);
    if (occurredAt < task.plan.periodStart || occurredAt >= planPeriodEndExclusive(task.plan.periodEnd)) {
      throw new BadRequestException({ code: 'TASK_RESULT_OUTSIDE_PLAN_PERIOD' });
    }
    if (dto.reportedUnit.trim() !== task.metric.unit) {
      throw new BadRequestException({ code: 'TASK_RESULT_UNIT_MISMATCH' });
    }
    const latest = ownedAssignment.results[0];
    if (ownedAssignment.status === TaskStatus.COMPLETED &&
      latest?.verification?.status !== TaskVerificationStatus.VERIFIED) {
      throw new ConflictException({ code: 'TASK_ALREADY_COMPLETED' });
    }
    if (latest && !latest.verification) {
      throw new ConflictException({ code: 'TASK_RESULT_AWAITING_VERIFICATION' });
    }
    if (latest?.verification?.status === TaskVerificationStatus.PENDING_VERIFICATION) {
      throw new ConflictException({ code: 'TASK_RESULT_AWAITING_VERIFICATION' });
    }

    const evidenceFileIds = dto.evidenceFileIds ?? [];
    if (evidenceFileIds.length > 0) {
      const availableFiles = await this.prisma.fileAsset.findMany({
        where: {
          id: { in: evidenceFileIds },
          branchId: task.branchId,
          scanStatus: FileScanStatus.AVAILABLE,
          deletedAt: null,
          expiresAt: { gt: new Date() },
        },
        select: { id: true },
      });
      if (availableFiles.length !== evidenceFileIds.length) {
        throw new BadRequestException({ code: 'TASK_EVIDENCE_FILE_UNAVAILABLE' });
      }
    }

    const expiresAt = taskEvidenceExpiresAt(task.plan.periodEnd);
    if (preparedEvidence.length > 0 && expiresAt <= new Date()) {
      throw new BadRequestException({ code: 'TASK_EVIDENCE_RETENTION_EXPIRED' });
    }

    const uploadedEvidence: Array<PreparedTaskEvidenceFile & {
      id: string;
      storageKey: string;
      sha256: string;
    }> = [];
    try {
      for (const file of preparedEvidence) {
        const id = randomUUID();
        const storageKey = `${id}${file.extension}`;
        uploadedEvidence.push({
          ...file,
          id,
          storageKey,
          sha256: createHash('sha256').update(file.buffer).digest('hex'),
        });
        await this.evidenceStorage.put(storageKey, file.buffer, file.mimeType);
      }

      if (uploadedEvidence.length > 0 && expiresAt <= new Date()) {
        throw new BadRequestException({ code: 'TASK_EVIDENCE_RETENTION_EXPIRED' });
      }

      const result = await this.prisma.$transaction(async (tx) => {
        const created = await tx.taskResult.create({
          data: {
            taskId: task.id,
            assignmentId: ownedAssignment.id,
            revision: (latest?.revision ?? 0) + 1,
            submittedById: actor.id,
            reportedValue: new Prisma.Decimal(dto.reportedValue),
            reportedUnit: dto.reportedUnit.trim(),
            narrative: dto.narrative.trim(),
            occurredAt,
            ...(evidenceFileIds.length > 0 || uploadedEvidence.length > 0 ? {
              evidenceFiles: {
                create: [
                  ...evidenceFileIds.map((fileId) => ({
                    file: { connect: { id: fileId } },
                    linkedBy: { connect: { id: actor.id } },
                  })),
                  ...uploadedEvidence.map((file) => ({
                    file: {
                      create: {
                        id: file.id,
                        objectKey: file.storageKey,
                        originalName: file.originalName,
                        mimeType: file.mimeType,
                        sizeBytes: file.sizeBytes,
                        sha256: file.sha256,
                        scanStatus: FileScanStatus.AVAILABLE,
                        scannedAt: new Date(),
                        expiresAt,
                        branch: { connect: { id: task.branchId } },
                        uploadedBy: { connect: { id: actor.id } },
                      },
                    },
                    linkedBy: { connect: { id: actor.id } },
                  })),
                ],
              },
            } : {}),
          },
          include: resultEvidenceInclude,
        });
        await tx.taskAssignment.update({
          where: { id: ownedAssignment.id },
          data: { status: TaskStatus.IN_PROGRESS },
        });
        await tx.task.update({
          where: { id: task.id },
          data: { status: TaskStatus.IN_PROGRESS },
        });
        await this.audit.write(tx, {
          actor,
          action: 'task.result.submitted',
          targetType: 'task-result',
          targetId: created.id,
          branchId: task.branchId,
          afterState: {
            taskId: task.id,
            assignmentId: ownedAssignment.id,
            revision: created.revision,
            reportedValue: dto.reportedValue,
            reportedUnit: dto.reportedUnit.trim(),
            occurredAt: occurredAt.toISOString(),
            evidenceFileIds: [...evidenceFileIds, ...uploadedEvidence.map((file) => file.id)],
          },
          requestId: requestId(request),
        });
        return created;
      });
      return {
        ...result,
        reportedValue: result.reportedValue.toNumber(),
        verificationStatus: TaskVerificationStatus.PENDING_VERIFICATION,
      };
    } catch (error) {
      const cleanupErrors: unknown[] = [];
      for (const file of uploadedEvidence) {
        try {
          await this.evidenceStorage.remove(file.storageKey);
        } catch (cleanupError) {
          cleanupErrors.push(cleanupError);
        }
      }
      if (cleanupErrors.length > 0) {
        this.logger.error(
          `Failed to clean up ${cleanupErrors.length} task evidence upload(s) after submission failure`,
        );
        throw new InternalServerErrorException({ code: 'TASK_EVIDENCE_CLEANUP_FAILED' });
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({ code: 'TASK_RESULT_CONCURRENT_SUBMISSION' });
      }
      throw error;
    }
  }

  async downloadEvidence(actor: ActorContext, resultId: string, fileId: string) {
    this.assertStaff(actor);
    const evidence = await this.prisma.taskResultEvidence.findFirst({
      where: { resultId, fileId },
      include: {
        result: {
          select: {
            assignment: { select: { assigneeId: true } },
            task: {
              select: {
                branchId: true,
                deletedAt: true,
                plan: { select: { deletedAt: true } },
              },
            },
          },
        },
        file: {
          select: {
            objectKey: true,
            originalName: true,
            mimeType: true,
            scanStatus: true,
            expiresAt: true,
            legalHold: true,
            deletedAt: true,
          },
        },
      },
    });
    if (!evidence || evidence.result.task.deletedAt || evidence.result.task.plan.deletedAt) {
      throw new NotFoundException({ code: 'TASK_EVIDENCE_FILE_NOT_FOUND' });
    }

    await this.access.assertResourceAccess(actor.id, 'tasks.read', undefined, {
      assigneeId: evidence.result.assignment.assigneeId,
      branchId: evidence.result.task.branchId,
    });

    const file = evidence.file;
    if (file.scanStatus !== FileScanStatus.AVAILABLE || file.deletedAt ||
      (!file.legalHold && file.expiresAt !== null && file.expiresAt <= new Date())) {
      throw new NotFoundException({ code: 'TASK_EVIDENCE_FILE_NOT_FOUND' });
    }

    return {
      content: await this.evidenceStorage.read(file.objectKey),
      originalName: file.originalName,
      mimeType: file.mimeType,
    };
  }

  async deleteEvidence(actor: ActorContext, resultId: string, fileId: string, request?: ActorRequest) {
    this.assertStaff(actor);
    const adminGrant = await this.prisma.userRoleGrant.findFirst({
      where: { userId: actor.id, branchId: null, role: { key: 'ADMIN' } },
      select: { id: true },
    });
    if (!adminGrant) {
      throw new ForbiddenException({ code: 'TASK_EVIDENCE_ADMIN_REQUIRED' });
    }

    const evidence = await this.prisma.taskResultEvidence.findFirst({
      where: { resultId, fileId },
      include: {
        result: {
          select: {
            task: {
              select: {
                branchId: true,
                deletedAt: true,
                plan: { select: { deletedAt: true } },
              },
            },
          },
        },
        file: {
          select: {
            objectKey: true,
            scanStatus: true,
            deletedAt: true,
            legalHold: true,
            expiresAt: true,
          },
        },
      },
    });
    if (!evidence || evidence.result.task.deletedAt || evidence.result.task.plan.deletedAt) {
      throw new NotFoundException({ code: 'TASK_EVIDENCE_FILE_NOT_FOUND' });
    }

    const file = evidence.file;
    if (file.deletedAt || file.scanStatus === FileScanStatus.DELETED) return { deleted: true };
    if (file.scanStatus !== FileScanStatus.AVAILABLE &&
      file.scanStatus !== FileScanStatus.DELETION_PENDING) {
      throw new NotFoundException({ code: 'TASK_EVIDENCE_FILE_NOT_FOUND' });
    }

    if (file.scanStatus === FileScanStatus.AVAILABLE) {
      await this.prisma.$transaction(async (tx) => {
        const marked = await tx.fileAsset.updateMany({
          where: {
            id: fileId,
            deletedAt: null,
            scanStatus: FileScanStatus.AVAILABLE,
          },
          data: { scanStatus: FileScanStatus.DELETION_PENDING },
        });
        if (marked.count === 0) {
          throw new NotFoundException({ code: 'TASK_EVIDENCE_FILE_NOT_FOUND' });
        }

        await this.audit.write(tx, {
          actor,
          action: 'task.result.evidence.deleted',
          targetType: 'task-evidence-file',
          targetId: fileId,
          branchId: evidence.result.task.branchId,
          beforeState: {
            scanStatus: file.scanStatus,
            legalHold: file.legalHold,
            expiresAt: file.expiresAt?.toISOString() ?? null,
          },
          afterState: {
            scanStatus: FileScanStatus.DELETION_PENDING,
            storageRemovalPending: true,
          },
          requestId: requestId(request),
        });
      });
    }

    try {
      await this.evidenceStorage.remove(file.objectKey);
      await this.prisma.fileAsset.updateMany({
        where: { id: fileId, scanStatus: FileScanStatus.DELETION_PENDING, deletedAt: null },
        data: { scanStatus: FileScanStatus.DELETED, deletedAt: new Date() },
      });
    } catch (error) {
      this.logger.error(
        `Failed to remove task evidence file (fileId=${fileId})`,
        error instanceof Error ? error.name : 'UnknownError',
      );
      throw new InternalServerErrorException({ code: 'TASK_EVIDENCE_DELETE_FAILED' });
    }

    return { deleted: true };
  }

  async verifyResult(
    actor: ActorContext,
    resultId: string,
    dto: VerifyTaskResultDto,
    request?: ActorRequest,
  ) {
    this.assertStaff(actor);
    if (dto.status === TaskVerificationStatus.PENDING_VERIFICATION) {
      throw new BadRequestException({ code: 'TASK_VERIFICATION_DECISION_REQUIRED' });
    }
    const requiresReason = dto.status !== TaskVerificationStatus.VERIFIED;
    const reason = dto.reason?.trim() || null;
    if (requiresReason && !reason) {
      throw new BadRequestException({ code: 'TASK_VERIFICATION_REASON_REQUIRED' });
    }

    const result = await this.prisma.taskResult.findUnique({
      where: { id: resultId },
      include: {
        task: { include: { plan: { select: { deletedAt: true } } } },
        assignment: {
          include: {
            results: { orderBy: { revision: 'desc' }, take: 1, select: { id: true } },
          },
        },
        verification: true,
      },
    });
    if (!result || result.task.deletedAt || result.task.plan.deletedAt) {
      throw new NotFoundException({ code: 'TASK_RESULT_NOT_FOUND' });
    }
    if (result.assignment.results[0]?.id !== result.id) {
      throw new ConflictException({ code: 'TASK_RESULT_NOT_LATEST' });
    }
    if (result.verification) {
      throw new ConflictException({ code: 'TASK_RESULT_ALREADY_REVIEWED' });
    }
    if (result.submittedById === actor.id) {
      const canSelfVerify = await this.prisma.userRoleGrant.findFirst({
        where: { userId: actor.id, branchId: null, role: { key: { in: ['ADMIN', 'OPERATOR'] } } },
        select: { id: true },
      });
      if (!canSelfVerify) throw new ForbiddenException({ code: 'TASK_RESULT_SELF_VERIFICATION' });
    }
    await this.access.assertResourceAccess(actor.id, 'tasks.verify', undefined, {
      assigneeId: result.assignment.assigneeId,
      branchId: result.task.branchId,
    });

    const rejectedEvidence = dto.status === TaskVerificationStatus.REJECTED
      ? await this.prisma.taskResultEvidence.findMany({
        where: { resultId, file: { deletedAt: null } },
        select: { file: { select: { id: true, objectKey: true, scanStatus: true, legalHold: true } } },
      })
      : [];
    if (rejectedEvidence.some(({ file }) => file.legalHold)) {
      throw new ConflictException({ code: 'TASK_EVIDENCE_LEGAL_HOLD' });
    }

    try {
      const verification = await this.prisma.$transaction(async (tx) => {
        const verification = await tx.taskVerification.create({
          data: {
            resultId,
            verifierId: actor.id,
            status: dto.status,
            reason,
          },
          include: { verifier: { select: { id: true, username: true, displayName: true } } },
        });
        await tx.taskAssignment.update({
          where: { id: result.assignmentId },
          data: {
            status: dto.status === TaskVerificationStatus.VERIFIED
              ? TaskStatus.COMPLETED
              : TaskStatus.IN_PROGRESS,
          },
        });
        const incompleteAssignments = await tx.taskAssignment.count({
          where: {
            taskId: result.taskId,
            status: { not: TaskStatus.COMPLETED },
          },
        });
        await tx.task.update({
          where: { id: result.taskId },
          data: { status: incompleteAssignments === 0 ? TaskStatus.COMPLETED : TaskStatus.IN_PROGRESS },
        });
        if (dto.status === TaskVerificationStatus.REJECTED && rejectedEvidence.length) {
          await tx.fileAsset.updateMany({
            where: { id: { in: rejectedEvidence.map(({ file }) => file.id) }, deletedAt: null, legalHold: false },
            data: { scanStatus: FileScanStatus.DELETION_PENDING },
          });
          await this.audit.write(tx, {
            actor,
            action: 'task.result.evidence.deleted',
            targetType: 'task-result',
            targetId: resultId,
            branchId: result.task.branchId,
            reason,
            afterState: { deletedFileCount: rejectedEvidence.length, storageRemovalPending: true },
            requestId: requestId(request),
          });
        }
        await this.audit.write(tx, {
          actor,
          action: 'task.result.reviewed',
          targetType: 'task-result',
          targetId: resultId,
          branchId: result.task.branchId,
          reason,
          afterState: { status: dto.status },
          requestId: requestId(request),
        });
        return verification;
      });
      if (dto.status === TaskVerificationStatus.REJECTED) {
        for (const { file } of rejectedEvidence) {
          if (file.scanStatus !== FileScanStatus.AVAILABLE && file.scanStatus !== FileScanStatus.DELETION_PENDING) continue;
          try {
            await this.evidenceStorage.remove(file.objectKey);
            await this.prisma.fileAsset.updateMany({
              where: { id: file.id, scanStatus: FileScanStatus.DELETION_PENDING, deletedAt: null },
              data: { scanStatus: FileScanStatus.DELETED, deletedAt: new Date() },
            });
          } catch (error) {
            this.logger.error(`Failed to remove rejected task evidence (fileId=${file.id})`, error instanceof Error ? error.name : 'UnknownError');
          }
        }
      }
      return verification;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({ code: 'TASK_RESULT_ALREADY_REVIEWED' });
      }
      throw error;
    }
  }

  async kpi(actor: ActorContext, planId: string, query: KpiQueryDto = new KpiQueryDto()) {
    this.assertStaff(actor);
    const plan = await this.prisma.plan.findFirst({
      where: { id: planId, deletedAt: null },
      include: {
        branches: { select: { branchId: true } },
        metrics: { orderBy: { name: 'asc' } },
      },
    });
    if (!plan) throw new NotFoundException({ code: 'PLAN_NOT_FOUND' });

    const hasGlobalScope = await this.access.hasPermission(actor.id, 'kpi.read', AccessScope.ALL);
    const branchWideIds: string[] = [];
    const assignedIds: string[] = [];
    for (const { branchId } of plan.branches) {
      if (await this.access.hasPermission(actor.id, 'kpi.read', AccessScope.BRANCH, branchId)) {
        branchWideIds.push(branchId);
      }
      if (await this.access.hasPermission(actor.id, 'kpi.read', AccessScope.ASSIGNED, branchId)) {
        assignedIds.push(branchId);
      }
    }

    const assignedOnly = !hasGlobalScope && branchWideIds.length === 0;
    const permittedBranchIds = hasGlobalScope
      ? plan.branches.map(({ branchId }) => branchId)
      : assignedOnly
        ? assignedIds
        : branchWideIds;
    if (permittedBranchIds.length === 0) {
      throw new ForbiddenException({ code: 'RESOURCE_SCOPE_DENIED' });
    }
    if (!assignedOnly && permittedBranchIds.length !== plan.branches.length) {
      throw new ForbiddenException({ code: 'KPI_REQUIRES_FULL_PLAN_BRANCH_SCOPE' });
    }
    const period = kpiPeriodBounds(query, plan.periodStart, plan.periodEnd);

    const assignments = await this.prisma.taskAssignment.findMany({
      where: {
        task: {
          planId,
          deletedAt: null,
          branchId: { in: permittedBranchIds },
        },
        ...(assignedOnly ? { assigneeId: actor.id } : {}),
      },
      select: {
        target: true,
        task: { select: { metricId: true } },
        results: {
          where: {
            verification: { is: { status: TaskVerificationStatus.VERIFIED } },
          },
          orderBy: { revision: 'desc' },
          take: 1,
          select: { reportedValue: true, occurredAt: true },
        },
      },
    });
    const totals = new Map<string, Prisma.Decimal>();
    const personalTargets = new Map<string, Prisma.Decimal>();
    const metricsWithoutCompletePersonalTarget = new Set<string>();
    for (const assignment of assignments) {
      if (assignedOnly) {
        const metricIdForTarget = assignment.task.metricId;
        if (assignment.target === null) {
          metricsWithoutCompletePersonalTarget.add(metricIdForTarget);
        } else {
          personalTargets.set(
            metricIdForTarget,
            (personalTargets.get(metricIdForTarget) ?? new Prisma.Decimal(0)).plus(assignment.target),
          );
        }
      }
      const latest = assignment.results[0];
      if (!latest || latest.occurredAt < period.start || latest.occurredAt >= period.end) continue;
      totals.set(
        assignment.task.metricId,
        (totals.get(assignment.task.metricId) ?? new Prisma.Decimal(0)).plus(latest.reportedValue),
      );
    }

    return plan.metrics.map((metric) => {
      const verifiedTotal = totals.get(metric.id) ?? new Prisma.Decimal(0);
      const target = assignedOnly
        ? metricsWithoutCompletePersonalTarget.has(metric.id)
          ? null
          : personalTargets.get(metric.id) ?? null
        : metric.target;
      const remaining = target?.minus(verifiedTotal) ?? null;
      return {
        metricId: metric.id,
        name: metric.name,
        unit: metric.unit,
        target: target?.toNumber() ?? null,
        verifiedTotal: verifiedTotal.toNumber(),
        remaining: remaining ? (remaining.isPositive() ? remaining : new Prisma.Decimal(0)).toNumber() : null,
        achievementRate: !target || target.isZero()
          ? null
          : verifiedTotal.dividedBy(target).times(100).toDecimalPlaces(2).toNumber(),
      };
    });
  }

  private assertStaff(actor: ActorContext) {
    if (actor.type !== 'STAFF') {
      throw new ForbiddenException({ code: 'STAFF_ACCESS_REQUIRED' });
    }
  }

  private async isGlobalAdmin(userId: string) {
    return Boolean(await this.prisma.userRoleGrant.findFirst({
      where: { userId, branchId: null, role: { key: { in: ['ADMIN', 'OPERATOR'] } } },
      select: { id: true },
    }));
  }
}
