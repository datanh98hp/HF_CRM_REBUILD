DELETE FROM "RolePermission"
WHERE "permissionKey" = 'loan-products.manage'
  AND "roleId" IN (
    SELECT "id"
    FROM "Role"
    WHERE "key" = 'MANAGE'
  );
