import { Global, Module } from '@nestjs/common';
import { RuntimeConfigModule } from '../../runtime-config/runtime-config.module.js';
import { AIAgentRedisClient } from './ai-agent-redis.client.js';
import { RedisWorkflowRateLimiter } from './redis-workflow-rate-limiter.service.js';
export const AI_AGENT_RATE_LIMITER = Symbol('AI_AGENT_RATE_LIMITER');
@Global()
@Module({
  imports: [RuntimeConfigModule],
  providers: [AIAgentRedisClient, RedisWorkflowRateLimiter, { provide: AI_AGENT_RATE_LIMITER, useExisting: RedisWorkflowRateLimiter }],
  exports: [AI_AGENT_RATE_LIMITER, RedisWorkflowRateLimiter],
})
export class AIAgentRateLimitModule {}
