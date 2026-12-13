# Phase C — Shared Redis rate limiting

This increment supplies the concrete shared adapter for the workflow rate-limit port.

- Uses a Redis Lua script to atomically increment a fixed-window counter and set its TTL.
- Uses a SHA-256 digest of the authenticated actor ID in Redis keys; raw actor identifiers are not exposed in key names.
- Defaults to 20 workflow starts per actor per 60-second window.
- Counter keys expire at the exact fixed-window boundary, preventing stale keys from lingering into the next window.
- Returns HTTP 429 with `AI_RATE_LIMITED`, limit, window and retry-after seconds.
- Fails closed with HTTP 503 (`AI_RATE_LIMITER_UNAVAILABLE`) when Redis is unavailable or returns malformed data.
- Uses a dedicated Redis client and disconnects it during NestJS shutdown.
- Registers `AIAgentRateLimitModule` in `AppModule` and exports `AI_AGENT_RATE_LIMITER`.

## Configuration

```dotenv
AI_AGENT_RATE_LIMIT_WINDOW_SECONDS=60
AI_AGENT_RATE_LIMIT_MAX_REQUESTS=20
```

Bounds: window 1–3600 seconds; requests 1–1000. Existing `REDIS_URL` is reused.

## Remaining integration

The orchestration service must inject `AI_AGENT_RATE_LIMITER`. Workflow/session persistence, authenticated start/cancel/status routes and human approval persistence remain separate integration work. No write-capable CRM tools are enabled by this change.

## Verification

Unit tests cover atomic-script invocation, actor-key hashing, fixed-window expiry, limit enforcement, fail-closed Redis errors, malformed responses and invalid actor IDs. They are committed but have not been run in this GitHub-only session.
