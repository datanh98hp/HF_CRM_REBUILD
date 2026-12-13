import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentActor } from '../common/actor-context.js';
import type { ActorContext } from '../common/actor-context.js';
import { RequirePermission } from '../common/auth-metadata.js';
import { AIAgentPersistenceService } from './ai-agent-persistence.service.js';

class CreateSessionDto { title?: string; }
class EnqueueWorkflowDto { steps!: { id: string; toolName: string; input: Record<string, unknown>; continueOnError?: boolean }[]; }
class DecideApprovalDto { decision!: 'APPROVED' | 'REJECTED'; reason?: string; }

@Controller('ai')
@ApiTags('AI Agent')
@ApiBearerAuth()
export class AIAgentController {
  constructor(private readonly persistence: AIAgentPersistenceService) {}

  @RequirePermission('ai.assistant.use')
  @Post('sessions')
  createSession(@CurrentActor() actor: ActorContext, @Body() dto: CreateSessionDto) {
    return this.persistence.createSession(actor, dto.title);
  }

  @RequirePermission('ai.assistant.use')
  @Get('sessions')
  listSessions(@CurrentActor() actor: ActorContext, @Query('cursor') cursor?: string) {
    return this.persistence.listSessions(actor, cursor);
  }

  @RequirePermission('ai.assistant.use')
  @Get('sessions/:sessionId')
  getSession(@CurrentActor() actor: ActorContext, @Param('sessionId', ParseUUIDPipe) sessionId: string) {
    return this.persistence.getSession(actor, sessionId);
  }

  @RequirePermission('ai.assistant.use')
  @Patch('sessions/:sessionId/archive')
  archiveSession(@CurrentActor() actor: ActorContext, @Param('sessionId', ParseUUIDPipe) sessionId: string) {
    return this.persistence.archiveSession(actor, sessionId);
  }

  @RequirePermission('ai.assistant.use')
  @Post('sessions/:sessionId/workflows')
  enqueueWorkflow(
    @CurrentActor() actor: ActorContext,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() dto: EnqueueWorkflowDto,
  ) {
    return this.persistence.enqueueWorkflow(actor, sessionId, dto.steps);
  }

  @RequirePermission('ai.assistant.use')
  @Get('workflows/:workflowId')
  getWorkflow(@CurrentActor() actor: ActorContext, @Param('workflowId', ParseUUIDPipe) workflowId: string) {
    return this.persistence.getWorkflow(actor, workflowId);
  }

  @RequirePermission('ai.assistant.use')
  @Post('workflows/:workflowId/cancel')
  cancelWorkflow(@CurrentActor() actor: ActorContext, @Param('workflowId', ParseUUIDPipe) workflowId: string) {
    return this.persistence.requestCancellation(actor, workflowId);
  }

  @RequirePermission('ai.approvals.review')
  @Get('approvals/pending')
  pendingApprovals() {
    return this.persistence.listPendingApprovals();
  }

  @RequirePermission('ai.approvals.review')
  @Post('approvals/:approvalId/decision')
  decideApproval(
    @CurrentActor() actor: ActorContext,
    @Param('approvalId', ParseUUIDPipe) approvalId: string,
    @Body() dto: DecideApprovalDto,
  ) {
    if (dto.decision !== 'APPROVED' && dto.decision !== 'REJECTED') {
      throw new BadRequestException({ code: 'AI_APPROVAL_DECISION_INVALID' });
    }
    return this.persistence.decideApproval(actor, approvalId, dto.decision, dto.reason);
  }
}
