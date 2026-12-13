import { Module } from '@nestjs/common';
import { BackgroundQueueModule } from '../background-queue/background-queue.module.js';
import { CustomersModule } from '../customers/customers.module.js';
import { PlansModule } from '../plans/plans.module.js';
import { ReportsModule } from '../reports/reports.module.js';
import { PrismaModule } from '../database/prisma.module.js';
import { RuntimeConfigModule } from '../runtime-config/runtime-config.module.js';
import { AIAgentRateLimitModule, AI_AGENT_RATE_LIMITER } from './rate-limit/ai-agent-rate-limit.module.js';
import { AIAgentController } from './ai-agent.controller.js';
import { AIAgentPersistenceService } from './ai-agent-persistence.service.js';
import { AIAgentCryptoService, AIAgentToolExecutor, AIAgentWorkflowObserver, AIAgentApprovalHandoff, AIAgentWorkflowWorkerService } from './ai-agent-runtime.services.js';
import { WorkflowOrchestrator, type WorkflowRateLimiter } from './orchestration/workflow-orchestrator.js';
@Module({
  imports:[PrismaModule,RuntimeConfigModule,BackgroundQueueModule,AIAgentRateLimitModule,CustomersModule,PlansModule,ReportsModule],
  controllers:[AIAgentController],
  providers:[
    AIAgentCryptoService,AIAgentPersistenceService,AIAgentToolExecutor,AIAgentWorkflowObserver,AIAgentApprovalHandoff,AIAgentWorkflowWorkerService,
    {provide:WorkflowOrchestrator,inject:[AIAgentToolExecutor,AI_AGENT_RATE_LIMITER,AIAgentApprovalHandoff,AIAgentWorkflowObserver],useFactory:(tools:AIAgentToolExecutor,limiter:WorkflowRateLimiter,approvals:AIAgentApprovalHandoff,observer:AIAgentWorkflowObserver)=>new WorkflowOrchestrator(tools,limiter,approvals,observer)},
  ],
  exports:[AIAgentPersistenceService,AIAgentWorkflowWorkerService],
})
export class AIAgentModule {}
