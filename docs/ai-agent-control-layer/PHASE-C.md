# Phase C — Workflow orchestration

## Delivered in this branch

The orchestration core is framework-neutral and has no direct database, Prisma, network, shell, or model-provider dependency.

- Sequential multi-tool plans, limited to 8 steps by default.
- Validation of step IDs, static tool-name format, JSON object arguments, and serialized input size.
- Per-step timeout (10 seconds) and total workflow timeout (30 seconds).
- Caller cancellation through `AbortSignal`.
- Partial failure reporting. Execution stops on a failed step unless that step explicitly sets `continueOnError`.
- Human approval handoff. An executor may return `APPROVAL_REQUIRED`; the orchestrator creates a handoff and stops before subsequent steps. This is not approval and does not execute a write.
- Output size limit (32 KiB by default).
- Telemetry records actor/workflow/step IDs, duration, status and result count. It does not record prompts, tool arguments, customer data, or tool output.
- A mandatory rate-limit port, with a concrete shared Redis implementation registered in `AppModule`.

## Default limits

| Control | Default |
|---|---:|
| Steps per workflow | 8 |
| Serialized input per step | 8 KiB |
| Serialized output per step | 32 KiB |
| Step timeout | 10 seconds |
| Workflow timeout | 30 seconds |
| Workflow starts per actor | 20 per 60 seconds |

## Redis rate limiting

The shared Redis adapter uses an atomic Lua increment and a fixed-window key derived from a SHA-256 actor digest. It expires counters at the fixed-window boundary, returns HTTP 429 when the configured limit is exceeded, and fails closed with HTTP 503 if Redis is unavailable. See [PHASE-C-RATE-LIMIT.md](./PHASE-C-RATE-LIMIT.md).

## Remaining integration prerequisites

The current branch still does not contain a production AI session API, static tool registry, provider adapter, or persisted workflow/approval records. The CRM domain does not expose a generic approval-handoff endpoint for AI workflows.

Before production execution:

1. Bind tool execution to an explicit allowlist and existing domain services. Re-check each CRM permission and resource scope at execution time.
2. Add durable workflow/session/cancellation/approval records and migrations.
3. Bind approval to an existing human review route or add a separately reviewed approval workflow.
4. Expose actor-owned start/cancel/status APIs.
5. Add integration tests against PostgreSQL, Redis and the authenticated API.

No write-capable CRM tool is enabled by this change. The model must never receive Prisma access, arbitrary SQL, shell, filesystem, arbitrary URL, or unrestricted browser execution.

## Verification

Unit tests cover sequential execution, approval stop, partial failure, explicit continuation, step timeout, caller cancellation, maximum step count, rate-limit enforcement, and telemetry privacy. Redis limiter tests cover atomic counter invocation, actor-key hashing, fixed-window expiry, limit enforcement, fail-closed Redis errors, malformed responses and invalid actor IDs. Tests have not been run in this GitHub-only editing session. Build/typecheck and runtime integration remain unverified.
