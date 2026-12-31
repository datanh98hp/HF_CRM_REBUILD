import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Job, UnrecoverableError, Worker } from 'bullmq';
import { BACKGROUND_QUEUE_NAME } from '../background-queue/background-queue.constants.js';
import { redisConnectionOptions } from '../background-queue/redis-connection.js';
import { CustomerImportWorkerService } from '../customer-imports/customer-import-worker.service.js';
import { TaskEvidenceRetentionService } from '../plans/task-evidence-retention.service.js';
import { RuntimeConfigService } from '../runtime-config/runtime-config.service.js';
import { WebhooksService } from '../webhooks/webhooks.service.js';
import { WEBHOOK_PROCESSING_RATE_MAX, WEBHOOK_PROCESSING_RATE_WINDOW_MS, WEBHOOK_QUEUE_NAME } from '../webhooks/webhook-queue.constants.js';

@Injectable()
export class WorkerRuntimeService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WorkerRuntimeService.name);
  private worker: Worker | undefined;
  private webhookWorker: Worker | undefined;
  private failureDetailsCleanupTimer: NodeJS.Timeout | undefined;
  private taskEvidenceCleanupTimer: NodeJS.Timeout | undefined;

  constructor(
    private readonly config: RuntimeConfigService,
    private readonly customerImports: CustomerImportWorkerService,
    private readonly taskEvidenceRetention: TaskEvidenceRetentionService,
    private readonly webhooks: WebhooksService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.worker = new Worker(
      BACKGROUND_QUEUE_NAME,
      async (job: Job<Record<string, unknown>>) => this.process(job),
      {
        connection: redisConnectionOptions(this.config.value.redisUrl, null),
        concurrency: this.config.value.workerConcurrency,
      },
    );

    this.worker.on('ready', () => this.logger.log('Background worker is ready'));
    this.worker.on('error', (error: Error) => {
      this.logger.error('Background worker encountered an error', error.name);
    });
    this.worker.on('failed', (job, error: Error) => {
      this.logger.error(
        `Background job failed (name=${job?.name ?? 'unknown'}, id=${job?.id ?? 'unknown'})`,
        error.name,
      );
    });

    this.webhookWorker = new Worker(
      WEBHOOK_QUEUE_NAME,
      async (job: Job<Record<string, unknown>>) => {
        if (job.name !== 'webhook.process' || typeof job.data.callId !== 'string') {
          throw new UnrecoverableError('Webhook job metadata is invalid');
        }
        await this.webhooks.processQueuedCall(job.data.callId);
        return { status: 'processed' };
      },
      {
        connection: redisConnectionOptions(this.config.value.redisUrl, null),
        concurrency: WEBHOOK_PROCESSING_RATE_MAX,
        limiter: { max: WEBHOOK_PROCESSING_RATE_MAX, duration: WEBHOOK_PROCESSING_RATE_WINDOW_MS },
      },
    );
    this.webhookWorker.on('error', (error: Error) => {
      this.logger.error('Webhook worker encountered an error', error.name);
    });
    this.webhookWorker.on('failed', (job, error: Error) => {
      this.logger.error(`Webhook job failed (id=${job?.id ?? 'unknown'})`, error.name);
    });

    await this.worker.waitUntilReady();
    await this.webhookWorker.waitUntilReady();
    await this.cleanupExpiredFailureDetails();
    await this.cleanupExpiredTaskEvidence();
    this.failureDetailsCleanupTimer = setInterval(() => {
      void this.cleanupExpiredFailureDetails();
    }, 60 * 60 * 1_000);
    this.failureDetailsCleanupTimer.unref();
    this.taskEvidenceCleanupTimer = setInterval(() => {
      void this.cleanupExpiredTaskEvidence();
    }, 60 * 60 * 1_000);
    this.taskEvidenceCleanupTimer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.failureDetailsCleanupTimer) clearInterval(this.failureDetailsCleanupTimer);
    if (this.taskEvidenceCleanupTimer) clearInterval(this.taskEvidenceCleanupTimer);
    await this.worker?.close();
    await this.webhookWorker?.close();
  }

  private async process(job: Job<Record<string, unknown>>): Promise<{ status: string }> {
    if (job.name === 'system.healthcheck') return { status: 'ok' };
    if (job.name === 'customer-import.process') {
      const { batchId, format } = job.data;
      if (typeof batchId !== 'string' || (format !== 'csv' && format !== 'xlsx')) {
        throw new UnrecoverableError('Customer import job metadata is invalid');
      }
      return this.customerImports.process(batchId, format);
    }
    throw new UnrecoverableError(`No processor is registered for job type: ${job.name}`);
  }

  private async cleanupExpiredFailureDetails(): Promise<void> {
    try {
      const deletedRows = await this.customerImports.cleanupExpiredFailureDetails();
      if (deletedRows) {
        this.logger.log(`Purged expired customer import row details (rows=${deletedRows})`);
      }
    } catch (error) {
      this.logger.error(
        'Failed to purge expired customer import row details',
        error instanceof Error ? error.name : 'UnknownError',
      );
    }
  }

  private async cleanupExpiredTaskEvidence(): Promise<void> {
    try {
      const deletedFiles = await this.taskEvidenceRetention.cleanupExpiredFiles();
      if (deletedFiles) {
        this.logger.log(`Purged expired task evidence files (files=${deletedFiles})`);
      }
    } catch (error) {
      this.logger.error(
        'Failed to purge expired task evidence files',
        error instanceof Error ? error.name : 'UnknownError',
      );
    }
  }
}
