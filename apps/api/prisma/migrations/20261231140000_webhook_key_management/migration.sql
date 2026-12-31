ALTER TABLE "WebhookConfig"
  ADD COLUMN IF NOT EXISTS "apiKeyEncrypted" TEXT,
  ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMPTZ(3);

CREATE INDEX IF NOT EXISTS "WebhookConfig_deletedAt_createdAt_idx" ON "WebhookConfig"("deletedAt", "createdAt");
CREATE INDEX IF NOT EXISTS "WebhookCall_createdAt_idx" ON "WebhookCall"("createdAt");
