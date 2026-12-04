DELETE FROM "RolePermission"
WHERE "roleId" IN (
  SELECT "id"
  FROM "Role"
  WHERE "key" = 'MANAGE'
);
