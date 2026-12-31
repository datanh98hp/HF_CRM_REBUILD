CREATE TABLE "WebhookConfig" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "endpointKey" VARCHAR(64) NOT NULL,
    "apiKeyHash" CHAR(64) NOT NULL,
    "eventType" VARCHAR(40) NOT NULL,
    "branchId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "WebhookConfig_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WebhookCall" (
    "id" UUID NOT NULL,
    "configId" UUID NOT NULL,
    "requestId" VARCHAR(64) NOT NULL,
    "method" VARCHAR(10) NOT NULL,
    "sourceIp" VARCHAR(64),
    "requestBody" TEXT NOT NULL,
    "responseBody" TEXT,
    "statusCode" INTEGER,
    "success" BOOLEAN NOT NULL DEFAULT false,
    "errorCode" VARCHAR(120),
    "durationMs" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WebhookCall_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WebhookConfig_endpointKey_key" ON "WebhookConfig"("endpointKey");
CREATE INDEX "WebhookConfig_eventType_isActive_idx" ON "WebhookConfig"("eventType", "isActive");
CREATE UNIQUE INDEX "WebhookCall_requestId_key" ON "WebhookCall"("requestId");
CREATE INDEX "WebhookCall_configId_createdAt_idx" ON "WebhookCall"("configId", "createdAt");
CREATE INDEX "WebhookCall_success_createdAt_idx" ON "WebhookCall"("success", "createdAt");
CREATE INDEX "WebhookCall_requestId_idx" ON "WebhookCall"("requestId");

ALTER TABLE "WebhookConfig" ADD CONSTRAINT "WebhookConfig_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WebhookConfig" ADD CONSTRAINT "WebhookConfig_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WebhookCall" ADD CONSTRAINT "WebhookCall_configId_fkey" FOREIGN KEY ("configId") REFERENCES "WebhookConfig"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
