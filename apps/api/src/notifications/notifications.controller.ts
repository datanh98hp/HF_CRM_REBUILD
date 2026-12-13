import { BadRequestException, Body, Controller, Get, Logger, Param, Post, Put, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Authenticated } from '../common/auth-metadata.js';
import { CurrentActor } from '../common/actor-context.js';
import type { ActorContext } from '../common/actor-context.js';
import { NotificationsService } from './notifications.service.js';

@ApiTags('notifications')
@ApiBearerAuth()
@Authenticated()
@Controller('notifications')
export class NotificationsController {
  private readonly logger = new Logger(NotificationsController.name);

  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  async list(@CurrentActor() actor: ActorContext) {
    const [items, unreadCount, setting] = await Promise.all([
      this.notifications.list(actor.id),
      this.notifications.unreadCount(actor.id),
      this.notifications.setting(actor.id),
    ]);
    return { items, unreadCount, setting };
  }

  @Get('setting')
  setting(@CurrentActor() actor: ActorContext) {
    return this.notifications.setting(actor.id);
  }

  @Put('setting')
  updateSetting(@CurrentActor() actor: ActorContext, @Body() body: { enabled?: boolean }) {
    if (typeof body.enabled !== 'boolean') {
      throw new BadRequestException({ code: 'NOTIFICATION_SETTING_REQUIRED' });
    }
    return this.notifications.updateSetting(actor.id, body.enabled);
  }

  @Post(':notificationId/read')
  markRead(
    @CurrentActor() actor: ActorContext,
    @Param('notificationId') notificationId: string,
  ) {
    return this.notifications.markRead(actor.id, notificationId);
  }

  @Post('read-all')
  async markAllRead(@CurrentActor() actor: ActorContext) {
    await this.notifications.markAllRead(actor.id);
    return { ok: true };
  }

  @Get('stream')
  stream(
    @CurrentActor() actor: ActorContext,
    @Res() response: any,
  ) {
    response.status(200);
    response.setHeader('Content-Type', 'text/event-stream');
    response.setHeader('Cache-Control', 'no-cache, no-transform');
    response.setHeader('Connection', 'keep-alive');
    response.flushHeaders?.();
    response.write(': connected\n\n');

    let closed = false;
    let polling = false;
    const delivered = new Map<string, number>();
    const poll = async () => {
      if (closed || polling) return;
      polling = true;
      try {
        const enabled = await this.notifications.setting(actor.id);
        if (!enabled.enabled) {
          response.end();
          return;
        }
        const cutoff = new Date(Date.now() - 30_000);
        const events = await this.notifications.streamItems(actor.id, cutoff);
        const now = Date.now();
        for (const [id, seenAt] of delivered) {
          if (seenAt < now - 60_000) delivered.delete(id);
        }
        for (const event of events) {
          if (delivered.has(event.id)) continue;
          delivered.set(event.id, now);
          response.write(`id: ${event.id}\n`);
          response.write('event: notification\n');
          response.write(`data: ${JSON.stringify(event)}\n\n`);
        }
        if (!events.length) response.write(': heartbeat\n\n');
      } catch (error) {
        this.logger.error('Notification SSE polling failed', error instanceof Error ? error.stack : undefined);
        response.end();
        return;
      } finally {
        polling = false;
      }
      if (!closed) timer = setTimeout(() => void poll(), 1_500);
    };

    let timer: ReturnType<typeof setTimeout>;
    void poll();
    const close = () => {
      closed = true;
      clearTimeout(timer);
    };
    response.on('close', close);
  }

}
