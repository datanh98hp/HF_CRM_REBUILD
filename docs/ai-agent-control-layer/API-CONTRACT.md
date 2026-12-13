# AI Agent Control Layer — API Contract

Base prefix: `/api/v1/ai`

All endpoints require the existing staff bearer token and active PostgreSQL session. The actor is resolved by `JwtAuthGuard`; callers must not send `userId`, roles, permissions, branch scope or ownership attributes.

## POST /chat

Request:
```json
{
  "sessionId": null,
  "message": "Tìm khách hàng Nguyễn Văn A đang được tôi phụ trách"
}
```

Rules:
- `sessionId` is optional; if supplied, it must be a UUID and owned by the authenticated actor.
- `message` is required, trimmed, bounded (initial max 4,000 characters).
- Unknown properties are rejected by the existing global ValidationPipe.
- Tool execution is read-only in Phase A.

Response:
```json
{
  "sessionId": "uuid",
  "messageId": "uuid",
  "status": "ANSWERED",
  "response": "Có 2 khách hàng phù hợp trong phạm vi được cấp.",
  "toolCalls": [
    {
      "name": "customer.search",
      "status": "SUCCEEDED",
      "resultCount": 2
    }
  ]
}
```

## GET /sessions

Returns sessions owned by the authenticated actor, newest first, cursor-paginated. No cross-user or admin-wide listing in the initial release.

## GET /sessions/:sessionId/messages

Returns messages only if the session belongs to the authenticated actor. Return safe message DTOs; do not include provider credentials, internal prompts, hidden tool schemas, raw PII tool payloads or chain-of-thought.

## GET /tools

Returns only tool metadata that the actor is currently authorized to invoke. It does not grant permission and is not the authorization boundary.

## GET /status

Returns readiness state such as:
```json
{
  "localProvider": "READY",
  "cloudProvider": "CONFIGURED_BUT_DISABLED_FOR_CRM_DATA",
  "toolExecution": "READ_ONLY"
}
```
Never return API keys, complete internal base URLs, stack traces or secret configuration.

## Error codes

| HTTP | Code | Meaning |
|---|---|---|
| 400 | AI_MESSAGE_INVALID | Invalid message or DTO |
| 401 | UNAUTHORIZED | Missing/expired staff session |
| 403 | PERMISSION_DENIED | AI feature or underlying tool permission missing |
| 403 | AI_SESSION_ACCESS_DENIED | Session does not belong to actor |
| 409 | AI_PROVIDER_UNAVAILABLE | Required local provider unavailable |
| 422 | AI_TOOL_ARGUMENT_INVALID | Model arguments failed schema validation |
| 429 | AI_RATE_LIMITED | Actor/session rate limit reached |
| 500 | AI_REQUEST_FAILED | Safe generic failure; details remain server-side |

## Future write endpoint (not enabled in Phase A)

A future `POST /plans/:planId/confirm` must accept only a one-time opaque confirmation token. The server must bind the token to actor, session, exact plan hash, expiry and policy version; then re-read resource state and re-check permissions before executing. Never accept a model-generated `confirmed: true`.
