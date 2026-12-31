import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module.js';
import { WebhookQueueModule } from './webhook-queue.module.js';
import { WebhooksController } from './webhooks.controller.js';
import { WebhooksService } from './webhooks.service.js';

@Module({ imports: [CustomersModule, WebhookQueueModule], controllers: [WebhooksController], providers: [WebhooksService], exports: [WebhooksService] })
export class WebhooksModule {}
