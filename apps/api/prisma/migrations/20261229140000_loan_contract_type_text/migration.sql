ALTER TABLE "LoanContract"
ALTER COLUMN "contractType" TYPE VARCHAR(100) USING "contractType"::text;

ALTER TABLE "LoanContract"
ALTER COLUMN "contractType" SET DEFAULT 'UNCLASSIFIED';

DROP TYPE "LoanContractType";
