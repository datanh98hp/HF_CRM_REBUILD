import { Global, Module } from '@nestjs/common';
import { Queue } from 'bullmq';
import { RuntimeConfigModule } from '../runtime-config/runtime-config.module.js';
import { RuntimeConfigService } from '../runtime-config/runtime-config.service.js';
import { redisConnectionOptions } from '../background-queue/redis-connection.js';
import { WEBHOOK_QUEUE, WEBHOOK_QUEUE_NAME } from './webhook-queue.constants.js';
import { WebhookQueueService } from './webhook-queue.service.js';

@Global()
@Module({
  imports: [RuntimeConfigModule],
  providers: [
    {
      provide: WEBHOOK_QUEUE,
      inject: [RuntimeConfigService],
      useFactory: (config: RuntimeConfigService) => new Queue(WEBHOOK_QUEUE_NAME, {
        connection: redisConnectionOptions(config.value.redisUrl, 1),
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 1_000 },
          removeOnComplete: { age: 86_400, count: 10_000 },
          removeOnFail: { age: 604_800, count: 10_000 },
        },
      }),
    },
    WebhookQueueService,
  ],
  exports: [WebhookQueueService],
})
export class WebhookQueueModule {}
