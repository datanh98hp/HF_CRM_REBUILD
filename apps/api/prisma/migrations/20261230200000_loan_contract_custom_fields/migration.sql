ALTER TABLE "LoanContract"
ADD COLUMN "customFields" JSONB NOT NULL DEFAULT '[]'::jsonb;
