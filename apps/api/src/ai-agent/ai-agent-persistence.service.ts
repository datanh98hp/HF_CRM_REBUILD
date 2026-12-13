import { createHash } from 'node:crypto';
import { BackgroundQueueService } from '../background-queue/background-queue.service.js';
import { AIAgentCryptoService } from './ai-agent-runtime.services.js';
import {
  BadRequestException, ForbiddenException, Injectable, NotFoundException, Inject, ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AI_AGENT_RATE_LIMITER } from './rate-limit/ai-agent-rate-limit.module.js';
import type { WorkflowRateLimiter } from './orchestration/workflow-orchestrator.js';
import type { ActorContext } from '../common/actor-context.js';

type PlanStep = { id: string; toolName: string; input: Record<string, unknown>; continueOnError?: boolean };

const ALLOWED_TOOL_NAMES = new Set([
  'customer.search', 'customer.get', 'loan-request.search',
  'task.calendar', 'plan.list', 'report.get',
]);

function digest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

@Injectable()
export class AIAgentPersistenceService {
  constructor(private readonly prisma: PrismaService, private readonly queue: BackgroundQueueService, private readonly crypto: AIAgentCryptoService, @Inject(AI_AGENT_RATE_LIMITER) private readonly rateLimiter: WorkflowRateLimiter) {}

  async createSession(actor: ActorContext, title?: string) {
    const session = await this.prisma.aIAgentSession.create({
      data: { ownerId: actor.id, title: title?.trim() || 'New AI session' },
      select: { id: true, title: true, status: true, createdAt: true, updatedAt: true },
    });
    return session;
  }

  async listSessions(actor: ActorContext, cursor?: string, take = 25) {
    const rows = await this.prisma.aIAgentSession.findMany({
      where: { ownerId: actor.id, status: 'ACTIVE' },
      orderBy: [{ lastActiveAt: 'desc' }, { id: 'desc' }],
      take: Math.min(Math.max(take, 1), 50),
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      select: { id: true, title: true, status: true, lastActiveAt: true, createdAt: true, updatedAt: true },
    });
    return { items: rows, nextCursor: rows.length === Math.min(Math.max(take, 1), 50) ? rows.at(-1)?.id : null };
  }

  async getSession(actor: ActorContext, sessionId: string) {
    const session = await this.prisma.aIAgentSession.findFirst({
      where: { id: sessionId, ownerId: actor.id },
      include: {
        workflows: { orderBy: { createdAt: 'desc' }, take: 20, select: { id:true,status:true,stepCount:true,startedAt:true,completedAt:true,durationMs:true,errorCode:true,createdAt:true,updatedAt:true,steps:{orderBy:{createdAt:'asc'},select:{id:true,stepKey:true,toolName:true,status:true,resultCount:true,durationMs:true,errorCode:true,startedAt:true,completedAt:true,createdAt:true}} } },
        approvals: { where: { status: 'PENDING' }, orderBy: { createdAt: 'desc' } },
      },
    });
    if (!session) throw new NotFoundException({ code: 'AI_SESSION_NOT_FOUND' });
    return session;
  }

  async archiveSession(actor: ActorContext, sessionId: string) {
    const updated = await this.prisma.aIAgentSession.updateMany({
      where: { id: sessionId, ownerId: actor.id, status: 'ACTIVE' },
      data: { status: 'ARCHIVED', archivedAt: new Date() },
    });
    if (updated.count !== 1) throw new NotFoundException({ code: 'AI_SESSION_NOT_FOUND' });
    return { status: 'ARCHIVED' as const };
  }

  async enqueueWorkflow(actor: ActorContext, sessionId: string, steps: PlanStep[]) {
    await this.rateLimiter.assertWithinLimit(actor.id);
    if (!Array.isArray(steps) || steps.length < 1 || steps.length > 8) {
      throw new BadRequestException({ code: 'WORKFLOW_STEP_LIMIT_EXCEEDED' });
    }
    const ids = new Set<string>();
    for (const step of steps) {
      if (!step || !/^[a-zA-Z0-9_-]{1,64}$/.test(step.id) || ids.has(step.id)) {
        throw new BadRequestException({ code: 'WORKFLOW_STEP_ID_INVALID' });
      }
      ids.add(step.id);
      if (!ALLOWED_TOOL_NAMES.has(step.toolName) ||
        !step.input || typeof step.input !== 'object' || Array.isArray(step.input)) {
        throw new BadRequestException({ code: ALLOWED_TOOL_NAMES.has(step.toolName) ? 'WORKFLOW_STEP_INVALID' : 'WORKFLOW_TOOL_NOT_ALLOWED' });
      }
      const serialized = JSON.stringify(step.input);
      if (Buffer.byteLength(serialized, 'utf8') > 8192) {
        throw new BadRequestException({ code: 'WORKFLOW_INPUT_TOO_LARGE' });
      }
    }
    const session = await this.prisma.aIAgentSession.findFirst({
      where: { id: sessionId, ownerId: actor.id, status: 'ACTIVE' },
      select: { id: true },
    });
    if (!session) throw new NotFoundException({ code: 'AI_SESSION_NOT_FOUND' });

    // Only hashes and allowlisted tool identifiers are persisted; raw arguments may contain CRM PII.
    const run = await this.prisma.$transaction(async (tx) => {
      const run = await tx.aIWorkflowRun.create({
        data: {
          sessionId, actorId: actor.id, planDigest: digest(steps), planCiphertext: this.crypto.encrypt(steps), stepCount: steps.length,
          steps: { create: steps.map((step) => ({
            stepKey: step.id, toolName: step.toolName, inputDigest: digest(step.input),
          })) },
        },
        include: { steps: { orderBy: { createdAt: 'asc' } } },
      });
      await tx.aIAgentSession.update({ where: { id: sessionId }, data: { lastActiveAt: new Date() } });
      return run;
    });
    try { await this.queue.enqueue('ai-workflow.execute', { workflowId: run.id }, run.id); }
    catch { await this.prisma.aIWorkflowRun.updateMany({where:{id:run.id,status:'QUEUED'},data:{status:'FAILED',errorCode:'WORKFLOW_QUEUE_UNAVAILABLE',completedAt:new Date()}}); throw new ServiceUnavailableException({code:'AI_WORKFLOW_QUEUE_UNAVAILABLE'}); }
    return { id: run.id, sessionId: run.sessionId, status: run.status, stepCount: run.stepCount, createdAt: run.createdAt, steps: run.steps.map(({ id, stepKey, toolName, status, createdAt }) => ({ id, stepKey, toolName, status, createdAt })) };
  }

  async getWorkflow(actor: ActorContext, workflowId: string) {
    const run = await this.prisma.aIWorkflowRun.findFirst({
      where: { id: workflowId, actorId: actor.id },
      include: { steps: { orderBy: { createdAt: 'asc' } }, approvals: { orderBy: { createdAt: 'desc' } } },
    });
    if (!run) throw new NotFoundException({ code: 'AI_WORKFLOW_NOT_FOUND' });
    const { planCiphertext: _planCiphertext, steps, ...safeRun } = run;
    return { ...safeRun, steps: steps.map(({ inputDigest: _inputDigest, resultCiphertext, ...step }) => ({ ...step, output: resultCiphertext ? this.crypto.decrypt<unknown>(resultCiphertext) : undefined })) };
  }

  async requestCancellation(actor: ActorContext, workflowId: string) {
    const run = await this.prisma.aIWorkflowRun.findFirst({
      where: { id: workflowId, actorId: actor.id },
      select: { id: true, status: true },
    });
    if (!run) throw new NotFoundException({ code: 'AI_WORKFLOW_NOT_FOUND' });
    if (!['QUEUED', 'RUNNING'].includes(run.status)) {
      throw new BadRequestException({ code: 'AI_WORKFLOW_NOT_CANCELLABLE' });
    }
    const now = new Date();
    await this.prisma.aIWorkflowRun.updateMany({
      where: { id: workflowId, actorId: actor.id, status: { in: ['QUEUED', 'RUNNING'] } },
      data: {
        cancellationRequestedAt: now,
        ...(run.status === 'QUEUED' ? { status: 'CANCELLED', completedAt: now } : {}),
      },
    });
    return { status: run.status === 'QUEUED' ? 'CANCELLED' : 'CANCELLATION_REQUESTED' };
  }

  async listPendingApprovals() {
    return this.prisma.aIApprovalRequest.findMany({
      where: { status: 'PENDING', OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
      orderBy: { createdAt: 'asc' },
      take: 100,
      select: {
        id: true, kind: true, resourceId: true, summary: true, createdAt: true, expiresAt: true,
        requester: { select: { id: true, displayName: true } },
      },
    });
  }

  async decideApproval(actor: ActorContext, approvalId: string, decision: 'APPROVED' | 'REJECTED', reason?: string) {
    const now = new Date();
    const updated = await this.prisma.aIApprovalRequest.updateMany({
      where: {
        id: approvalId, status: 'PENDING',
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      data: { status: decision, reviewerId: actor.id, decisionReason: reason?.trim() || null, decidedAt: now },
    });
    if (updated.count !== 1) throw new NotFoundException({ code: 'AI_APPROVAL_NOT_PENDING' });
    return { id: approvalId, status: decision, decidedAt: now };
  }

  async assertSessionOwner(actor: ActorContext, sessionId: string) {
    const exists = await this.prisma.aIAgentSession.count({ where: { id: sessionId, ownerId: actor.id } });
    if (!exists) throw new ForbiddenException({ code: 'AI_SESSION_ACCESS_DENIED' });
  }
}
