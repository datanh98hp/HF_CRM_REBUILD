ALTER TABLE "Branch"
ADD COLUMN "deletedAt" TIMESTAMPTZ(3);

CREATE INDEX "Branch_deletedAt_idx" ON "Branch"("deletedAt");
