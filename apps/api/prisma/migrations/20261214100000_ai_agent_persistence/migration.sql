CREATE TYPE "AIAgentSessionStatus" AS ENUM ('ACTIVE', 'ARCHIVED');
CREATE TYPE "AIWorkflowStatus" AS ENUM ('QUEUED', 'RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED', 'CANCELLED', 'TIMED_OUT', 'WAITING_APPROVAL');
CREATE TYPE "AIWorkflowStepStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED', 'SKIPPED');
CREATE TYPE "AIApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED');

CREATE TABLE "AIAgentSession" (
  "id" UUID NOT NULL,
  "ownerId" UUID NOT NULL,
  "title" VARCHAR(160) NOT NULL DEFAULT 'New AI session',
  "status" "AIAgentSessionStatus" NOT NULL DEFAULT 'ACTIVE',
  "lastActiveAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "archivedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "AIAgentSession_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AIAgentSession_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AIAgentSession_ownerId_status_lastActiveAt_idx" ON "AIAgentSession"("ownerId", "status", "lastActiveAt");

CREATE TABLE "AIWorkflowRun" (
  "id" UUID NOT NULL,
  "sessionId" UUID NOT NULL,
  "actorId" UUID NOT NULL,
  "status" "AIWorkflowStatus" NOT NULL DEFAULT 'QUEUED',
  "planDigest" CHAR(64) NOT NULL,
  "stepCount" INTEGER NOT NULL,
  "cancellationRequestedAt" TIMESTAMPTZ(3),
  "startedAt" TIMESTAMPTZ(3),
  "completedAt" TIMESTAMPTZ(3),
  "durationMs" INTEGER,
  "errorCode" VARCHAR(80),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "AIWorkflowRun_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AIWorkflowRun_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AIAgentSession"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AIWorkflowRun_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "AIWorkflowRun_actorId_status_createdAt_idx" ON "AIWorkflowRun"("actorId", "status", "createdAt");
CREATE INDEX "AIWorkflowRun_sessionId_createdAt_idx" ON "AIWorkflowRun"("sessionId", "createdAt");
CREATE INDEX "AIWorkflowRun_status_createdAt_idx" ON "AIWorkflowRun"("status", "createdAt");

CREATE TABLE "AIWorkflowStep" (
  "id" UUID NOT NULL,
  "workflowRunId" UUID NOT NULL,
  "stepKey" VARCHAR(64) NOT NULL,
  "toolName" VARCHAR(80) NOT NULL,
  "status" "AIWorkflowStepStatus" NOT NULL DEFAULT 'PENDING',
  "inputDigest" CHAR(64) NOT NULL,
  "resultCount" INTEGER,
  "durationMs" INTEGER,
  "errorCode" VARCHAR(80),
  "startedAt" TIMESTAMPTZ(3),
  "completedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "AIWorkflowStep_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AIWorkflowStep_workflowRunId_fkey" FOREIGN KEY ("workflowRunId") REFERENCES "AIWorkflowRun"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AIWorkflowStep_workflowRunId_stepKey_key" ON "AIWorkflowStep"("workflowRunId", "stepKey");
CREATE INDEX "AIWorkflowStep_workflowRunId_status_idx" ON "AIWorkflowStep"("workflowRunId", "status");

CREATE TABLE "AIApprovalRequest" (
  "id" UUID NOT NULL,
  "sessionId" UUID NOT NULL,
  "workflowRunId" UUID NOT NULL,
  "requesterId" UUID NOT NULL,
  "reviewerId" UUID,
  "kind" VARCHAR(80) NOT NULL,
  "resourceId" VARCHAR(128) NOT NULL,
  "summary" VARCHAR(500) NOT NULL,
  "status" "AIApprovalStatus" NOT NULL DEFAULT 'PENDING',
  "decisionReason" VARCHAR(1000),
  "expiresAt" TIMESTAMPTZ(3),
  "decidedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "AIApprovalRequest_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AIApprovalRequest_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AIAgentSession"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AIApprovalRequest_workflowRunId_fkey" FOREIGN KEY ("workflowRunId") REFERENCES "AIWorkflowRun"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AIApprovalRequest_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "AIApprovalRequest_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "AIApprovalRequest_status_createdAt_idx" ON "AIApprovalRequest"("status", "createdAt");
CREATE INDEX "AIApprovalRequest_requesterId_status_createdAt_idx" ON "AIApprovalRequest"("requesterId", "status", "createdAt");
CREATE INDEX "AIApprovalRequest_reviewerId_status_createdAt_idx" ON "AIApprovalRequest"("reviewerId", "status", "createdAt");
CREATE INDEX "AIApprovalRequest_workflowRunId_status_idx" ON "AIApprovalRequest"("workflowRunId", "status");

ALTER TABLE "AIWorkflowRun" ADD COLUMN "planCiphertext" TEXT;
ALTER TABLE "AIWorkflowStep" ADD COLUMN "resultCiphertext" TEXT;
