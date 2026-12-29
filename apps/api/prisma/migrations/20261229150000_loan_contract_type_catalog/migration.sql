CREATE TABLE "LoanContractTypeDefinition" (
  "code" VARCHAR(100) NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "LoanContractTypeDefinition_pkey" PRIMARY KEY ("code")
);

CREATE INDEX "LoanContractTypeDefinition_isActive_sortOrder_idx"
  ON "LoanContractTypeDefinition"("isActive", "sortOrder");

INSERT INTO "LoanContractTypeDefinition" ("code", "name", "sortOrder", "isActive", "updatedAt")
VALUES
  ('UNCLASSIFIED', 'Chưa phân loại', 0, true, CURRENT_TIMESTAMP),
  ('UNSECURED', 'Tín chấp', 1, true, CURRENT_TIMESTAMP),
  ('MORTGAGE', 'Thế chấp', 2, true, CURRENT_TIMESTAMP);

INSERT INTO "LoanContractTypeDefinition" ("code", "name", "sortOrder", "isActive", "updatedAt")
SELECT DISTINCT contract_type."contractType", contract_type."contractType", 100, true, CURRENT_TIMESTAMP
FROM "LoanContract" AS contract_type
WHERE NOT EXISTS (
  SELECT 1 FROM "LoanContractTypeDefinition" AS definition
  WHERE definition."code" = contract_type."contractType"
);

ALTER TABLE "LoanContract"
ADD CONSTRAINT "LoanContract_contractType_fkey"
FOREIGN KEY ("contractType") REFERENCES "LoanContractTypeDefinition"("code")
ON DELETE RESTRICT ON UPDATE CASCADE;
