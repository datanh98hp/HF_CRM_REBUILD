import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { CurrentActor } from '../common/actor-context.js';
import type { ActorContext, ActorRequest } from '../common/actor-context.js';
import { Authenticated, RequirePermission } from '../common/auth-metadata.js';
import {
  TASK_EVIDENCE_MAX_FILE_BYTES,
  TASK_EVIDENCE_MAX_FILE_COUNT,
} from './task-evidence.constants.js';
import {
  CreateTaskDto,
  KpiQueryDto,
  SubmitTaskResultDto,
  UpdateTaskDto,
  VerifyTaskResultDto,
} from './tasks.dto.js';
import { TasksService } from './tasks.service.js';
import type { TaskEvidenceUploadFile } from './tasks.service.js';

type DownloadResponse = {
  setHeader(name: string, value: string): void;
};

@Controller()
@ApiTags('plans, tasks and KPI')
@ApiBearerAuth()
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @RequirePermission('tasks.read')
  @Get('plans/:planId/tasks')
  list(
    @CurrentActor() actor: ActorContext,
    @Param('planId', new ParseUUIDPipe()) planId: string,
  ) {
    return this.tasks.list(actor, planId);
  }

  @RequirePermission('tasks.read')
  @Get('tasks/calendar')
  calendar(@CurrentActor() actor: ActorContext) {
    return this.tasks.calendar(actor);
  }

  @RequirePermission('tasks.read')
  @Get('tasks/:taskId/context')
  context(
    @CurrentActor() actor: ActorContext,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
  ) {
    return this.tasks.context(actor, taskId);
  }

  @Authenticated()
  @Get('tasks/:taskId/edit-context')
  editContext(
    @CurrentActor() actor: ActorContext,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
  ) {
    return this.tasks.editContext(actor, taskId);
  }

  @RequirePermission('tasks.manage')
  @Post('plans/:planId/tasks')
  create(
    @CurrentActor() actor: ActorContext,
    @Param('planId', new ParseUUIDPipe()) planId: string,
    @Body() dto: CreateTaskDto,
    @Req() request: ActorRequest,
  ) {
    return this.tasks.create(actor, planId, dto, request);
  }

  @Authenticated()
  @Patch('tasks/:taskId')
  update(
    @CurrentActor() actor: ActorContext,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
    @Body() dto: UpdateTaskDto,
    @Req() request: ActorRequest,
  ) {
    return this.tasks.update(actor, taskId, dto, request);
  }

  @RequirePermission('tasks.submit')
  @Post('tasks/:taskId/results')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FilesInterceptor('evidenceFiles', TASK_EVIDENCE_MAX_FILE_COUNT, {
    limits: { fileSize: TASK_EVIDENCE_MAX_FILE_BYTES },
  }))
  submitResult(
    @CurrentActor() actor: ActorContext,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
    @Body() dto: SubmitTaskResultDto,
    @Req() request: ActorRequest,
    @UploadedFiles() files: TaskEvidenceUploadFile[] | undefined,
  ) {
    return this.tasks.submitResult(actor, taskId, dto, request, files ?? []);
  }

  @RequirePermission('tasks.read')
  @Get('task-results/:resultId/evidence/:fileId')
  async downloadEvidence(
    @CurrentActor() actor: ActorContext,
    @Param('resultId', new ParseUUIDPipe()) resultId: string,
    @Param('fileId', new ParseUUIDPipe()) fileId: string,
    @Res({ passthrough: true }) response: DownloadResponse,
  ) {
    const file = await this.tasks.downloadEvidence(actor, resultId, fileId);
    const asciiName = file.originalName
      .replace(/[^\x20-\x7e]/g, '_')
      .replace(/["\\;]/g, '_');
    const encodedName = encodeURIComponent(file.originalName)
      .replace(/['()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
    response.setHeader('Content-Type', file.mimeType);
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${asciiName}"; filename*=UTF-8''${encodedName}`,
    );
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(file.content);
  }

  @RequirePermission('tasks.read')
  @Delete('task-results/:resultId/evidence/:fileId')
  deleteEvidence(
    @CurrentActor() actor: ActorContext,
    @Param('resultId', new ParseUUIDPipe()) resultId: string,
    @Param('fileId', new ParseUUIDPipe()) fileId: string,
    @Req() request: ActorRequest,
  ) {
    return this.tasks.deleteEvidence(actor, resultId, fileId, request);
  }

  @RequirePermission('tasks.verify')
  @Post('task-results/:resultId/verifications')
  verifyResult(
    @CurrentActor() actor: ActorContext,
    @Param('resultId', new ParseUUIDPipe()) resultId: string,
    @Body() dto: VerifyTaskResultDto,
    @Req() request: ActorRequest,
  ) {
    return this.tasks.verifyResult(actor, resultId, dto, request);
  }

  @RequirePermission('kpi.read')
  @Get('plans/:planId/kpi')
  kpi(
    @CurrentActor() actor: ActorContext,
    @Param('planId', new ParseUUIDPipe()) planId: string,
    @Query() query: KpiQueryDto,
  ) {
    return this.tasks.kpi(actor, planId, query);
  }
}
