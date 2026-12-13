import { Injectable, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { RuntimeConfigService } from '../../runtime-config/runtime-config.service.js';
@Injectable()
export class AIAgentRedisClient extends Redis implements OnModuleDestroy {
  constructor(config: RuntimeConfigService) {
    super(config.value.redisUrl, { maxRetriesPerRequest: 1, enableReadyCheck: true, lazyConnect: false });
  }
  onModuleDestroy(): void { this.disconnect(); }
}
