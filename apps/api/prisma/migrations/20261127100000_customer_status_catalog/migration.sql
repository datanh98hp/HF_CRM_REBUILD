ALTER TABLE "Customer"
  ALTER COLUMN "status" DROP DEFAULT,
  ALTER COLUMN "status" TYPE VARCHAR(64) USING "status"::text,
  ALTER COLUMN "status" SET DEFAULT 'NEW';

ALTER TABLE "CustomerStatusHistory"
  ALTER COLUMN "fromStatus" TYPE VARCHAR(64) USING "fromStatus"::text,
  ALTER COLUMN "toStatus" TYPE VARCHAR(64) USING "toStatus"::text;

DROP TYPE "CustomerStatus";

CREATE TABLE "CustomerStatusDefinition" (
  "code" VARCHAR(64) NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "color" VARCHAR(16) NOT NULL DEFAULT 'gray',
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "isSystem" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "CustomerStatusDefinition_pkey" PRIMARY KEY ("code")
);

CREATE INDEX "CustomerStatusDefinition_isActive_sortOrder_idx"
  ON "CustomerStatusDefinition"("isActive", "sortOrder");

INSERT INTO "CustomerStatusDefinition" ("code", "name", "color", "sortOrder", "isActive", "isSystem", "updatedAt")
VALUES
  ('NEW', 'Mới', 'blue', 0, true, false, CURRENT_TIMESTAMP),
  ('CONTACTED', 'Đã liên hệ', 'cyan', 1, true, false, CURRENT_TIMESTAMP),
  ('QUALIFIED', 'Đủ điều kiện', 'green', 2, true, false, CURRENT_TIMESTAMP),
  ('IN_PROGRESS', 'Đang tư vấn', 'amber', 3, true, false, CURRENT_TIMESTAMP),
  ('CONVERTED', 'Đã có khoản vay chuyển đổi', 'violet', 4, true, true, CURRENT_TIMESTAMP),
  ('CLOSED', 'Đã đóng', 'gray', 5, true, false, CURRENT_TIMESTAMP);
