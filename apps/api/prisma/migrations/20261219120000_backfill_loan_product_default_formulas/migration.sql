DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "LoanProduct" product
    WHERE product."currentFormulaVersion" = 0
      AND product."createdById" IS NULL
      AND NOT EXISTS (SELECT 1 FROM "User")
  ) THEN
    RAISE EXCEPTION 'Cannot backfill loan product formulas without an existing user to attribute them to';
  END IF;
END $$;

WITH candidates AS (
  SELECT
    product."id",
    COALESCE(MAX(formula."version"), 0) + 1 AS "version",
    COALESCE(
      product."createdById",
      (SELECT "id" FROM "User" ORDER BY "createdAt", "id" LIMIT 1)
    ) AS "createdById"
  FROM "LoanProduct" product
  LEFT JOIN "LoanProductFormulaVersion" formula
    ON formula."productId" = product."id"
  WHERE product."currentFormulaVersion" = 0
  GROUP BY product."id", product."createdById"
),
inserted AS (
  INSERT INTO "LoanProductFormulaVersion" (
    "id",
    "productId",
    "version",
    "interestFormula",
    "monthlyPaymentFormula",
    "variables",
    "createdById"
  )
  SELECT
    gen_random_uuid(),
    candidates."id",
    candidates."version",
    'principal * annualRatePercent / 100 * termMonths / 12',
    '(principal + principal * annualRatePercent / 100 * termMonths / 12) / termMonths',
    '[]'::JSONB,
    candidates."createdById"
  FROM candidates
  RETURNING "productId", "version"
)
UPDATE "LoanProduct" product
SET
  "currentFormulaVersion" = inserted."version",
  "updatedAt" = CURRENT_TIMESTAMP
FROM inserted
WHERE product."id" = inserted."productId";
