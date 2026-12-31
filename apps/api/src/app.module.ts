import { Module } from '@nestjs/common';
import { AccessControlModule } from './access-control/access-control.module.js';
import { AuditModule } from './audit/audit.module.js';
import { AuthModule } from './auth/auth.module.js';
import { BackgroundQueueModule } from './background-queue/background-queue.module.js';
import { PrismaModule } from './database/prisma.module.js';
import { RuntimeConfigModule } from './runtime-config/runtime-config.module.js';
import { HealthModule } from './health/health.module.js';
import { CustomersModule } from './customers/customers.module.js';
import { PlansModule } from './plans/plans.module.js';
import { CustomerImportsModule } from './customer-imports/customer-imports.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { WebhooksModule } from './webhooks/webhooks.module.js';

@Module({
  imports: [
    RuntimeConfigModule,
    NotificationsModule,
    DashboardModule,
    PrismaModule,
    BackgroundQueueModule,
    AccessControlModule,
    AuditModule,
    AuthModule,
    // Register the static import-batches route before the generic customers/:customerId route.
    CustomerImportsModule,
    CustomersModule,
    PlansModule,
    ReportsModule,
    WebhooksModule,
    HealthModule,
  ],
})
export class AppModule {}
