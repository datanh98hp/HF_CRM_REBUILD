CREATE TABLE "CustomerStatusTransition" (
  "fromCode" VARCHAR(64) NOT NULL,
  "toCode" VARCHAR(64) NOT NULL,
  "requiresReason" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "CustomerStatusTransition_pkey" PRIMARY KEY ("fromCode", "toCode"),
  CONSTRAINT "CustomerStatusTransition_fromCode_fkey" FOREIGN KEY ("fromCode") REFERENCES "CustomerStatusDefinition"("code") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CustomerStatusTransition_toCode_fkey" FOREIGN KEY ("toCode") REFERENCES "CustomerStatusDefinition"("code") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CustomerStatusTransition_no_self_transition" CHECK ("fromCode" <> "toCode")
);

CREATE INDEX "CustomerStatusTransition_toCode_idx" ON "CustomerStatusTransition"("toCode");

CREATE TABLE "CustomerStatusWorkflowConfig" (
  "id" INTEGER NOT NULL DEFAULT 1,
  "isEnforced" BOOLEAN NOT NULL DEFAULT false,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CustomerStatusWorkflowConfig_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CustomerStatusWorkflowConfig_singleton_check" CHECK ("id" = 1)
);

INSERT INTO "CustomerStatusWorkflowConfig" ("id", "isEnforced", "updatedAt")
VALUES (1, false, CURRENT_TIMESTAMP);
