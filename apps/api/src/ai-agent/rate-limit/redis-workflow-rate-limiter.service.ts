import { createHash } from 'node:crypto';
import { HttpException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { RuntimeConfigService } from '../../runtime-config/runtime-config.service.js';
import { AIAgentRedisClient } from './ai-agent-redis.client.js';
import type { WorkflowRateLimiter } from '../orchestration/workflow-orchestrator.js';

const INCREMENT_WINDOW_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
return { count, ttl }
`;

@Injectable()
export class RedisWorkflowRateLimiter implements WorkflowRateLimiter {
  constructor(
    private readonly redis: AIAgentRedisClient,
    private readonly config: RuntimeConfigService,
  ) {}

  async assertWithinLimit(actorId: string): Promise<void> {
    if (!actorId || actorId.length > 128) {
      throw new HttpException({ code: 'AI_RATE_LIMIT_ACTOR_INVALID' }, 400);
    }

    const windowMs = this.config.value.aiAgentRateLimitWindowSeconds * 1_000;
    const limit = this.config.value.aiAgentRateLimitMaxRequests;
    const now = Date.now();
    const windowId = Math.floor(now / windowMs);
    // Expire at the fixed-window boundary; otherwise keys can linger into the next window.
    const ttlToBoundaryMs = windowMs - (now % windowMs);
    const actorHash = createHash('sha256').update(actorId).digest('hex');
    const key = `ai-agent:rate-limit:${actorHash}:${windowId}`;

    let count: number;
    let ttlMs: number;
    try {
      const result: unknown = await this.redis.eval(
        INCREMENT_WINDOW_SCRIPT,
        1,
        key,
        String(ttlToBoundaryMs),
      );
      if (!Array.isArray(result) || result.length < 2) {
        throw new Error('Invalid Redis response');
      }
      count = Number(result[0]);
      ttlMs = Number(result[1]);
      if (
        !Number.isSafeInteger(count) || count < 1 ||
        !Number.isFinite(ttlMs) || ttlMs < 0
      ) {
        throw new Error('Invalid Redis counter values');
      }
    } catch {
      // Fail closed: a Redis outage must not silently disable the guard.
      throw new ServiceUnavailableException({ code: 'AI_RATE_LIMITER_UNAVAILABLE' });
    }

    if (count > limit) {
      throw new HttpException({
        code: 'AI_RATE_LIMITED',
        limit,
        windowSeconds: this.config.value.aiAgentRateLimitWindowSeconds,
        retryAfterSeconds: Math.max(1, Math.ceil(ttlMs / 1_000)),
      }, 429);
    }
  }
}
