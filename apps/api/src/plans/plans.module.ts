import { Module } from '@nestjs/common';
import { PlansController } from './plans.controller.js';
import { PlansService } from './plans.service.js';
import { TasksController } from './tasks.controller.js';
import { TasksService } from './tasks.service.js';
import { TaskEvidenceStorageModule } from './task-evidence-storage.module.js';
@Module({
  imports:[TaskEvidenceStorageModule],
  controllers:[PlansController,TasksController],
  providers:[PlansService,TasksService],
  exports:[PlansService,TasksService],
})
export class PlansModule {}
