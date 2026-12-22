ALTER TABLE "Task" ADD COLUMN "deletedAt" TIMESTAMPTZ(3);

UPDATE "Task" AS task
SET "deletedAt" = plan."deletedAt"
FROM "Plan" AS plan
WHERE task."planId" = plan."id"
  AND plan."deletedAt" IS NOT NULL
  AND task."deletedAt" IS NULL;

CREATE INDEX "Task_planId_deletedAt_idx" ON "Task"("planId", "deletedAt");
