import { Module } from '@nestjs/common';
import { PrismaModule } from '../database/prisma.module.js';
import { TaskEvidenceStorageModule } from './task-evidence-storage.module.js';
import { TaskEvidenceRetentionService } from './task-evidence-retention.service.js';

@Module({
  imports: [PrismaModule, TaskEvidenceStorageModule],
  providers: [TaskEvidenceRetentionService],
  exports: [TaskEvidenceRetentionService],
})
export class TaskEvidenceRetentionModule {}
