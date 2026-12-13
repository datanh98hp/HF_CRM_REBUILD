# AI Agent Control Layer — HF CRM Rebuild

> Repository-specific design. This document supersedes generic assumptions that do not match the current CRM source.

## 1. Repository baseline inspected

- Default branch at inspection: `main`, commit `85d0a7c7be30e145e5110916ff61e1cc7c4ea53f`.
- Application shape: npm workspaces; NestJS REST API, Next.js staff web, PostgreSQL/Prisma, Redis/BullMQ, Docker Compose and Caddy.
- Current identity is staff-only. `JwtAuthGuard` validates the bearer token and reloads the active PostgreSQL `AuthSession` and user on each request. Actor identity is `ActorContext { id, type: 'STAFF', sessionId }`.
- Authorization is already implemented in `AccessControlService`, `PermissionGuard`, `RequirePermission`, and the domain services. Reuse it; do not add Keycloak or a parallel RBAC database.
- Access scopes are `OWN`, `ASSIGNED`, `BRANCH`, and `ALL`. Branch scope inherits through the existing branch hierarchy.
- The current permission catalog is `apps/api/prisma/permission-catalog.json` and contains stable keys. Roles other than the explicitly configured operator do not receive functional permissions by default.
- Current audit writes use `AuditService.write(tx, input)`; that service also publishes notifications from the audit event. Do not use it for every read-only AI tool call because this would create notification side effects.
- Existing domain modules include customers/loan products/loan requests/contracts, plans/tasks/KPI, reports, access control, audit, notifications and background imports.
- There is no current conversation/message persistence or CRM chat controller. P0-5 realtime chat was intentionally removed from the active product scope. AI Assistant is a separate staff feature, not a reintroduction of customer/adviser realtime chat.

## 2. Domain corrections that constrain the Agent

1. The actual loan intake model is `LoanRequest`, with `LoanRequestStatus = OPEN | CLOSED | CANCELLED`. It is staff-recorded intake/tracking, not an automated eligibility or loan-approval workflow.
2. The actual contract model is `LoanContract`, with states `PENDING_REVIEW`, `APPROVED`, `AWAITING_CUSTOMER_CONFIRMATION`, `COMPLETED`, `REJECTED`, and `CANCELLED`. Contract review and completion rules must remain inside the existing `CustomersService`.
3. Customer verification is represented by `CustomerVerificationStatus` and phone verification fields. Do not invent an eKYC case workflow or assume KYC is a prerequisite unless a separate approved module is added.
4. Plans use `PlanStatus = DRAFT | PENDING_APPROVAL | ACTIVE | REJECTED | ARCHIVED`; tasks are created only against an ACTIVE plan, a metric in that plan, an included ACTIVE branch, and active assignees with a grant in that branch.
5. Task visibility and actions are assignment-aware. Reuse `TasksService`; do not query Task tables directly from the Agent.
6. Customer reads are scoped by the existing customer access helpers; loan request reads are scoped through the related customer; task reads use assignment and branch scope. Do not reconstruct these rules in prompts or duplicate them in AI code.

## 3. Target architecture

The AI layer is a feature module inside the existing modular monolith:

```text
Next.js staff web
  └── /ai-assistant (permission-gated UI)
        └── NestJS /api/v1/ai/*
              ├── AIAgentController
              ├── AIAgentService / Orchestrator
              ├── HybridProviderRouter
              ├── ToolRegistry (allowlist, JSON schemas)
              ├── ExecutionPlanner
              ├── Permission adapter -> AccessControlService
              ├── Domain adapters -> CustomersService / PlansService / TasksService / ReportsService
              ├── Session/message persistence -> PostgreSQL + Prisma
              └── AI tool trace + existing AuditEvent for state-changing operations
```

The Agent must not receive PrismaClient, SQL access, arbitrary repository access, filesystem access, or arbitrary HTTP tools. All domain operations are allowlisted calls to existing public service methods.

## 4. System Discovery

Discovery is a build/deployment-time process, not a runtime source-code scanner with write privileges.

Inputs:
- Prisma schema and permission catalog.
- NestJS module/controller metadata.
- Explicitly registered domain service adapters.
- Reviewed workflow specifications and current status enums.
- Existing API contracts and docs.

Outputs:
- Versioned module/entity/API metadata.
- Tool registry definitions with input JSON Schema, required permission key, risk level, sensitivity classification and handler key.
- Workflow metadata that documents existing state transitions without changing them.
- A source checksum and review status.

Never automatically expose every controller or Prisma model as an AI tool. New tools require code review and tests.

## 5. Initial tool catalogue (read-only first)

| Tool | Existing domain handler | Permission | Notes |
|---|---|---|---|
| `customer.search` | `CustomersService.list(actor, query)` | `customers.read` | Existing service applies customer resource scope |
| `customer.get` | `CustomersService.detail(actor, customerId)` | `customers.read` | Existing service checks resource access |
| `loan-request.search` | `CustomersService.listLoanRequests(actor, query)` | `loan-requests.read` | Related-customer scope is enforced by the service |
| `task.calendar` | `TasksService.calendar(actor)` | `tasks.read` | Assignment and branch scope are enforced by the service |
| `plan.list` | `PlansService.list(actor, query)` | `plans.read` | Existing service resolves OWN/ASSIGNED/BRANCH/ALL |
| `report.get` | `ReportsService.getReport(actor, reportType, query)` | `reports.read` | Existing report service resolves scoped filters |

No write tools are enabled in the first release. In particular, the Agent must not approve contracts, change contract status, change customer status, assign customers, create tasks, approve plans, delete records, or import customers until each action has a reviewed tool contract and an execution/confirmation design.

## 6. Authorization model

Every chat request:
1. Passes the existing JWT/session guard and obtains `request.actor`.
2. Requires the dedicated `ai.assistant.use` permission once that key is added to the permission catalog and assigned by an authorized administrator.
3. Builds the available tool list by checking each tool's underlying existing permission through `AccessControlService`.
4. Executes a tool only through its domain service, which performs its own resource-level checks.
5. Never accepts actor ID, role, scope, branch authority, or tenant authority from the model or request body.

For future write tools, the execution boundary must re-read the actor, resource and current policy immediately before the write, validate workflow state, enforce idempotency, and persist the business mutation and audit event in the same transaction where the domain service supports it. A chat confirmation is not an authorization grant.

Default policy is DENY. If a permission key, scope, resource, workflow state or policy version cannot be resolved, the tool is not executed.

## 7. Hybrid AI and data handling

- Local inference is the default for prompts, CRM context, customer data, loan data, task data and tool results.
- Cloud inference may only receive data explicitly classified as non-sensitive and approved by the data policy. No automatic fallback from local to cloud for a CRM-data request.
- Cloud API keys remain server-side. Provider endpoints are fixed configuration, not model-selected URLs.
- LLM output is untrusted. Tool name must match a static registry entry; tool arguments must pass schema validation.
- No model-generated SQL, shell, filesystem, browser, arbitrary URL fetch or dynamic code execution.
- Redact or omit CCCD, phone, email, address, contract documents, financial values and other unnecessary personal data from model context.
- Store message history with an explicit retention policy; tool traces should store tool name, permission key, status, duration and result count rather than full PII result payloads.

## 8. Workflow mapping

The first release is read-only and maps existing workflows:
- Customer: list/search/detail, current assignment and status history.
- Loan request: OPEN/CLOSED/CANCELLED tracking, related customer scope.
- Contract: current contract status and review history through existing service APIs; no model-invented transitions.
- Plan: DRAFT -> PENDING_APPROVAL -> ACTIVE / REJECTED, with archive rules enforced by PlansService.
- Task: create/list/submit/verify flows remain in TasksService; the Agent initially reads calendar and scoped tasks only.
- Reports: report type, period, branch and adviser filters are resolved by ReportsService.

## 9. API contract (initial)

- `POST /api/v1/ai/chat` — submit a staff message; creates or continues an owned session.
- `GET /api/v1/ai/sessions` — list only the authenticated actor's sessions.
- `GET /api/v1/ai/sessions/:sessionId/messages` — read messages only for a session owned by the actor.
- `GET /api/v1/ai/tools` — return the actor's currently available tool descriptions, not hidden tools.
- `GET /api/v1/ai/status` — provider readiness without exposing keys, internal URLs or secrets.

All endpoints use the existing global API prefix, validation pipe, correlation ID middleware, JWT/session guard and permission guard. API responses must not serialize Prisma models directly.

## 10. Database approach

Add only AI-owned tables; do not duplicate User, Role, Permission, Branch, Customer, LoanRequest, LoanContract, Plan or Task.

Initial persistence:
- `AIAgentSession`: actor-owned session.
- `AIAgentMessage`: USER/ASSISTANT messages, session FK, timestamps, safe metadata.
- `AIAgentToolCall`: tool name, permission key, status, duration, result count and session FK; no raw tool result by default.

Use UUIDs consistent with current CRM models and PostgreSQL `TIMESTAMPTZ(3)`. Add a reviewed Prisma migration. Do not run reset or rewrite any applied migration. Existing `AuditEvent` remains the audit source for state-changing domain actions.

## 11. Delivery phases and gates

### Phase A — foundation and read-only
- Add AI persistence models and additive migration.
- Add validated hybrid provider configuration.
- Add NestJS AI module and read-only tools.
- Add dedicated permission catalog key.
- Add session ownership and tool trace tests.
- Add Next.js assistant route only after API contract is stable.
- Keep write execution disabled.

### Phase B — controlled writes
- Add one write tool at a time, starting with low-risk task creation only if the existing plan/task constraints are met.
- Use preview, one-time confirmation bound to user/session/plan hash, idempotency, current permission re-check and existing domain service.
- Persist audit with the business mutation.
- No approvals, status transitions, customer deletion or contract operations until separate threat review and business approval.

### Phase C — workflow orchestration
- Multi-tool plans, bounded step count, cancellation, timeout and partial-failure handling.
- Approval handoff to the existing human approval routes.
- Observability, evaluation and rate limits.

## 12. Quality gates

Before merging:
- Prisma validate/generate and clean + upgrade migration tests.
- API unit and integration tests against isolated PostgreSQL.
- Session ownership / IDOR tests.
- Tool allowlist and malformed-argument tests.
- Permission revocation and scope-boundary tests.
- Prompt injection tests from user text and CRM record content.
- Local-provider timeout/unavailable tests; prove no private-data cloud fallback.
- Web typecheck/build and UI permission tests.
- Exact commands and pass/fail/blocked status documented.

Source inspection is not runtime verification. Do not claim production readiness until the repository's documented quality gates pass.
