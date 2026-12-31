import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { Job, Queue } from 'bullmq';
import { WEBHOOK_QUEUE, WEBHOOK_QUEUE_MAX_PENDING } from './webhook-queue.constants.js';

@Injectable()
export class WebhookQueueService implements OnModuleDestroy {
  constructor(@Inject(WEBHOOK_QUEUE) private readonly queue: Queue) {}

  async enqueueCall(callId: string): Promise<void> {
    const counts = await this.queue.getJobCounts('waiting', 'active', 'delayed', 'prioritized');
    const pending = counts.waiting + counts.active + counts.delayed + counts.prioritized;
    if (pending >= WEBHOOK_QUEUE_MAX_PENDING) throw new Error('WEBHOOK_QUEUE_FULL');
    await this.queue.add('webhook.process', { callId }, { jobId: callId });
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue.close();
  }
}
