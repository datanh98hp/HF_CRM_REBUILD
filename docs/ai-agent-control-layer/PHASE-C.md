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
- A mandatory rate-limit port checked before any tool executes.

## Default limits

| Control | Default |
|---|---:|
| Steps per workflow | 8 |
| Serialized input per step | 8 KiB |
| Serialized output per step | 32 KiB |
| Step timeout | 10 seconds |
| Workflow timeout | 30 seconds |

## Integration prerequisites

The current feature branch has architecture documentation and an `ai.assistant.use` permission catalog entry, but does not yet contain a production AI session API, static tool registry, provider adapter, Redis rate-limit adapter, or persisted workflow/approval records. The current CRM domain does not expose a generic approval-handoff endpoint for AI workflows.

Consequently, this Phase C commit adds the orchestration engine and its ports only. It does not claim to complete end-to-end AI execution. Before production wiring:

1. Bind tool execution to an explicit allowlist and existing domain services. Re-check each CRM permission and resource scope at execution time.
2. Implement a shared Redis rate limiter; do not use process-local limits across multiple API replicas.
3. Implement durable workflow, cancellation, and approval-handoff persistence.
4. Bind approval to an existing human review route or add a separately reviewed approval workflow.
5. Expose actor-owned start/cancel/status APIs and add integration tests.

No write-capable CRM tool is enabled by this change. The model must never receive Prisma access, arbitrary SQL, shell, filesystem, arbitrary URL, or unrestricted browser execution.

## Verification

Unit tests cover sequential execution, approval stop, partial failure, explicit continuation, step timeout, caller cancellation, maximum step count, rate-limit enforcement, and telemetry privacy. These tests are committed but have not been executed in this GitHub editing session. Build/typecheck and runtime integration remain unverified.
