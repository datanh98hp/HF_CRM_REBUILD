-- Notification settings and persisted in-app events.
CREATE TABLE "UserNotificationSetting" (
    "userId" UUID NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "UserNotificationSetting_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "UserNotificationSetting_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "UserNotification" (
    "id" UUID NOT NULL,
    "recipientId" UUID NOT NULL,
    "actorId" UUID,
    "action" VARCHAR(120) NOT NULL,
    "targetType" VARCHAR(80) NOT NULL,
    "targetId" VARCHAR(120),
    "branchId" UUID,
    "title" VARCHAR(160) NOT NULL,
    "body" VARCHAR(500) NOT NULL,
    "readAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserNotification_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "UserNotification_recipientId_fkey"
      FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "UserNotification_actorId_fkey"
      FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "UserNotification_recipientId_readAt_createdAt_idx"
  ON "UserNotification"("recipientId", "readAt", "createdAt");
CREATE INDEX "UserNotification_recipientId_createdAt_idx"
  ON "UserNotification"("recipientId", "createdAt");

-- CUSTOMER is no longer a staff login role.
DELETE FROM "RolePermission"
WHERE "roleId" IN (SELECT "id" FROM "Role" WHERE "key" = 'CUSTOMER');
DELETE FROM "UserRoleGrant"
WHERE "roleId" IN (SELECT "id" FROM "Role" WHERE "key" = 'CUSTOMER');
DELETE FROM "Role"
WHERE "key" = 'CUSTOMER';
