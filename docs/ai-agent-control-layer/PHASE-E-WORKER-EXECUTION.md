Phase E — BullMQ execution and CRM read-only tool registry

- Workflow plans are encrypted at rest with AES-256-GCM. The key is derived from AUTH_ACCESS_TOKEN_SECRET using a domain separator; changing that secret invalidates encrypted plans/results. API and worker must share this secret.
- BullMQ job payload contains only workflowId; no customer query terms or PII are placed in Redis job data.
- API enforces the shared Redis actor rate limit before inserting the workflow. Worker atomically claims QUEUED runs, polls cancellation requests, executes the bounded orchestrator and persists step status.
- Static tool executor delegates only to existing CustomersService, PlansService, TasksService and ReportsService. Their existing authorization and data-scope checks remain authoritative.
- Step outputs are encrypted before PostgreSQL persistence and decrypted only after actorId ownership verification.
- Human approval creates a pending approval request and pauses the workflow. A decision is recorded but does not execute a CRM mutation or automatically resume a write operation.
- Existing CRM service methods do not accept AbortSignal. Cancellation prevents later steps, but an in-flight read call can finish before the worker observes cancellation.

Deployment: deploy the migration, run Prisma client generation, build API and worker, and deploy both processes with identical AUTH_ACCESS_TOKEN_SECRET, Redis and PostgreSQL configuration.
