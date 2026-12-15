import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentActor } from '../common/actor-context.js';
import type { ActorContext } from '../common/actor-context.js';
import { RequirePermission } from '../common/auth-metadata.js';
import { Authenticated } from '../common/auth-metadata.js';
import { DashboardService } from './dashboard.service.js';

@Controller('dashboard')
@ApiTags('dashboard')
@ApiBearerAuth()
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Authenticated()
  @Get()
  getSummary(@CurrentActor() actor: ActorContext) {
    return this.dashboard.getSummary(actor);
  }
}
