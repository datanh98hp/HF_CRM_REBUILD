import { Module } from '@nestjs/common';
import { RuntimeConfigModule } from '../runtime-config/runtime-config.module.js';
import { CustomerImportWorkerModule } from '../customer-imports/customer-import-worker.module.js';
import { TaskEvidenceRetentionModule } from '../plans/task-evidence-retention.module.js';
import { AIAgentModule } from '../ai-agent/ai-agent.module.js';
import { WorkerRuntimeService } from './worker-runtime.service.js';
@Module({
  imports:[RuntimeConfigModule,CustomerImportWorkerModule,TaskEvidenceRetentionModule,AIAgentModule],
  providers:[WorkerRuntimeService],
})
export class WorkerModule {}
