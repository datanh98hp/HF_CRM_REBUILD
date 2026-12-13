import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service.js';
import { NotificationsModule } from '../notifications/notifications.module.js';

@Global()
@Module({ imports: [NotificationsModule], providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
