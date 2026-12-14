INSERT INTO "CustomerStatusDefinition" ("code", "name", "color", "sortOrder", "isActive", "isSystem", "updatedAt")
VALUES ('ASSIGNED', 'Phân công', 'cyan', 1, true, true, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;
