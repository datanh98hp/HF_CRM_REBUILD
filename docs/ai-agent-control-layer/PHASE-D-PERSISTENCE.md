# Phase D — Persistent AI sessions, workflow records and approval inbox

## Delivered in this phase
- Owner-scoped AI sessions with list, detail and archive operations.
- Persisted workflow runs and steps with status, timestamps, bounded step count and cancellation request state.
- Persisted human approval inbox with explicit reviewer decisions.
- API actor identity is always derived from the authenticated actor; request payloads cannot select an owner or reviewer.
- CRM tool arguments are not stored. Only SHA-256 digests, step IDs and static tool names are persisted to reduce PII exposure.
- Approval decisions are a human record only. They do not execute a CRM write action.

## API
- POST /api/v1/ai/sessions
- GET /api/v1/ai/sessions
- GET /api/v1/ai/sessions/:sessionId
- PATCH /api/v1/ai/sessions/:sessionId/archive
- POST /api/v1/ai/sessions/:sessionId/workflows
- GET /api/v1/ai/workflows/:workflowId
- POST /api/v1/ai/workflows/:workflowId/cancel
- GET /api/v1/ai/approvals/pending
- POST /api/v1/ai/approvals/:approvalId/decision

Permissions
- ai.assistant.use: session and workflow operations.
- ai.approvals.review: approval inbox and decisions; default-deny until explicitly granted.

## Important execution boundary
Workflow creation currently persists a QUEUED run and its step metadata. It does not yet dispatch to a worker or call the WorkflowOrchestrator. RUNNING cancellation is recorded as cancellationRequestedAt; a worker must observe it and abort its AbortController. The next phase must connect the static tool registry, worker/queue, orchestrator and approval handoff adapter.

## Migration and generation
Apply the additive migration with the normal Prisma migration deployment process, then run prisma generate for apps/api. No existing CRM table is altered or dropped.


## Tool allowlist
Workflow submission accepts only the Phase A read-only tools: `customer.search`, `customer.get`, `loan-request.search`, `task.calendar`, `plan.list`, and `report.get`. Unknown tool identifiers are rejected before persistence. No write tool is registered or accepted.
