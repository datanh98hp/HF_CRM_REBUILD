import { HttpException, ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, jest } from '@jest/globals';
import { RedisWorkflowRateLimiter } from './redis-workflow-rate-limiter.service.js';
function createLimiter(result: unknown) {
  const redis = { eval: jest.fn(async (..._args: unknown[]) => result) };
  const config = { value: { aiAgentRateLimitWindowSeconds: 60, aiAgentRateLimitMaxRequests: 2 } };
  return { limiter: new RedisWorkflowRateLimiter(redis as never, config as never), redis };
}
describe('RedisWorkflowRateLimiter', () => {
  it('runs an atomic counter script using a hashed actor key', async () => {
    const { limiter, redis } = createLimiter([1, 50_000]);
    await limiter.assertWithinLimit('staff-user-123');
    expect(redis.eval).toHaveBeenCalledTimes(1);
    const args = redis.eval.mock.calls[0] as unknown as unknown[];
    expect(args[0]).toContain("redis.call('INCR'");
    expect(args[2]).not.toContain('staff-user-123');
    expect(args[3]).toBe('60000');
  });
  it('rejects requests above the configured actor limit', async () => {
    const { limiter } = createLimiter([3, 25_000]);
    await expect(limiter.assertWithinLimit('staff-user-123')).rejects.toMatchObject({
      status: 429,
      response: { code: 'AI_RATE_LIMITED', limit: 2, retryAfterSeconds: 25 },
    });
  });
  it('fails closed when Redis is unavailable', async () => {
    const redis = { eval: jest.fn(async () => { throw new Error('connection refused'); }) };
    const limiter = new RedisWorkflowRateLimiter(redis as never, {
      value: { aiAgentRateLimitWindowSeconds: 60, aiAgentRateLimitMaxRequests: 2 },
    } as never);
    await expect(limiter.assertWithinLimit('staff-user-123')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
  it('rejects malformed Redis responses', async () => {
    const { limiter } = createLimiter('not-an-array');
    await expect(limiter.assertWithinLimit('staff-user-123')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
  it('rejects missing actor identifiers before Redis access', async () => {
    const { limiter, redis } = createLimiter([1, 50_000]);
    await expect(limiter.assertWithinLimit('')).rejects.toBeInstanceOf(HttpException);
    expect(redis.eval).not.toHaveBeenCalled();
  });
});
