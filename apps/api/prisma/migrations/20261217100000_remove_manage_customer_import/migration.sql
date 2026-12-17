DELETE FROM "RolePermission"
WHERE "permissionKey" = 'customers.import'
  AND "roleId" IN (
    SELECT "id"
    FROM "Role"
    WHERE "key" = 'MANAGE'
  );
