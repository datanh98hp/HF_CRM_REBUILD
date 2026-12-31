import { Module } from '@nestjs/common';
import { RuntimeConfigModule } from '../runtime-config/runtime-config.module.js';
import { CustomerImportWorkerModule } from '../customer-imports/customer-import-worker.module.js';
import { TaskEvidenceRetentionModule } from '../plans/task-evidence-retention.module.js';
import { WorkerRuntimeService } from './worker-runtime.service.js';
import { WebhooksModule } from '../webhooks/webhooks.module.js';

@Module({
  imports: [RuntimeConfigModule, CustomerImportWorkerModule, TaskEvidenceRetentionModule, WebhooksModule],
  providers: [WorkerRuntimeService],
})
export class WorkerModule {}
