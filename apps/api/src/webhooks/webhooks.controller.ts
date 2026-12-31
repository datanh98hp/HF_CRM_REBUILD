import { Body, Controller, Delete, Get, Headers, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentActor } from '../common/actor-context.js';
import type { ActorContext, ActorRequest } from '../common/actor-context.js';
import { Public, RequireAnyPermission } from '../common/auth-metadata.js';
import { CreateWebhookConfigDto, UpdateWebhookConfigDto, WebhookCallsQueryDto } from './webhooks.dto.js';
import { WebhooksService } from './webhooks.service.js';

@Controller('webhooks')
@ApiTags('webhooks')
@ApiBearerAuth()
export class WebhooksController {
  constructor(private readonly webhooks: WebhooksService) {}

  @RequireAnyPermission('webhooks.manage', 'roles.manage')
  @Post('configs')
  createConfig(@CurrentActor() actor: ActorContext, @Body() dto: CreateWebhookConfigDto) { return this.webhooks.createConfig(actor, dto); }

  @RequireAnyPermission('webhooks.read', 'roles.manage')
  @Get('configs')
  listConfigs(@CurrentActor() actor: ActorContext) { return this.webhooks.listConfigs(actor); }

  @RequireAnyPermission('webhooks.manage', 'roles.manage')
  @Patch('configs/:id')
  updateConfig(@CurrentActor() actor: ActorContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateWebhookConfigDto) { return this.webhooks.updateConfig(actor, id, dto); }

  @RequireAnyPermission('webhooks.manage', 'roles.manage')
  @Delete('configs/:id')
  deleteConfig(@CurrentActor() actor: ActorContext, @Param('id', ParseUUIDPipe) id: string) { return this.webhooks.deleteConfig(actor, id); }

  @RequireAnyPermission('webhooks.manage', 'roles.manage')
  @Get('configs/:id/api-key')
  getApiKey(@CurrentActor() actor: ActorContext, @Param('id', ParseUUIDPipe) id: string) { return this.webhooks.getApiKey(actor, id); }

  @RequireAnyPermission('webhooks.manage', 'roles.manage')
  @Post('configs/:id/rotate-api-key')
  rotateApiKey(@CurrentActor() actor: ActorContext, @Param('id', ParseUUIDPipe) id: string) { return this.webhooks.rotateApiKey(actor, id); }

  @RequireAnyPermission('webhooks.read', 'roles.manage')
  @Get('calls')
  listCalls(@CurrentActor() actor: ActorContext, @Query() query: WebhookCallsQueryDto) { return this.webhooks.listCalls(actor, query); }

  @RequireAnyPermission('webhooks.read', 'roles.manage')
  @Get('calls/:id')
  getCall(@CurrentActor() actor: ActorContext, @Param('id', ParseUUIDPipe) id: string) { return this.webhooks.getCall(actor, id); }

  @Public()
  @Post('incoming/:endpointKey')
  async receive(@Param('endpointKey') endpointKey: string, @Headers('x-webhook-key') apiKey: string | undefined, @Body() body: unknown, @Req() request: ActorRequest, @Res({ passthrough: true }) response: { status: (code: number) => void }) {
    const result = await this.webhooks.receive(endpointKey, apiKey, body, request);
    response.status(result.statusCode);
    return result.body;
  }
}
