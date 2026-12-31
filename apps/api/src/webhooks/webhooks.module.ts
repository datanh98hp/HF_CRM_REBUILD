import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module.js';
import { WebhooksController } from './webhooks.controller.js';
import { WebhooksService } from './webhooks.service.js';

@Module({ imports: [CustomersModule], controllers: [WebhooksController], providers: [WebhooksService] })
export class WebhooksModule {}
