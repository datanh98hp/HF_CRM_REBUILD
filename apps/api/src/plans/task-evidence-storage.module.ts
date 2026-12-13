import { Module } from '@nestjs/common';
import { CustomerImportFilesModule } from '../customer-imports/customer-import-files.module.js';
import { TaskEvidenceStorageService } from './task-evidence-storage.service.js';

@Module({
  imports: [CustomerImportFilesModule],
  providers: [TaskEvidenceStorageService],
  exports: [TaskEvidenceStorageService],
})
export class TaskEvidenceStorageModule {}
