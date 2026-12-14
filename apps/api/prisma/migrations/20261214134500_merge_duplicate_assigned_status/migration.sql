DO $$
DECLARE
  canonical_code TEXT;
  duplicate_code TEXT;
BEGIN
  SELECT definition."code"
  INTO canonical_code
  FROM "CustomerStatusDefinition" definition
  WHERE lower(definition."name") = lower('Phân công')
  ORDER BY
    EXISTS (
      SELECT 1 FROM "CustomerStatusTransition" transition
      WHERE transition."fromCode" = definition."code" OR transition."toCode" = definition."code"
    ) DESC,
    definition."isSystem" ASC,
    definition."sortOrder" ASC
  LIMIT 1;

  IF canonical_code IS NULL THEN
    RETURN;
  END IF;

  FOR duplicate_code IN
    SELECT definition."code"
    FROM "CustomerStatusDefinition" definition
    WHERE lower(definition."name") = lower('Phân công')
      AND definition."code" <> canonical_code
  LOOP
    UPDATE "Customer" SET "status" = canonical_code WHERE "status" = duplicate_code;
    UPDATE "CustomerStatusHistory"
    SET "fromStatus" = canonical_code WHERE "fromStatus" = duplicate_code;
    UPDATE "CustomerStatusHistory"
    SET "toStatus" = canonical_code WHERE "toStatus" = duplicate_code;

    DELETE FROM "CustomerStatusTransition" transition
    WHERE (transition."fromCode" = duplicate_code OR transition."toCode" = duplicate_code)
      AND EXISTS (
        SELECT 1
        FROM "CustomerStatusTransition" existing
        WHERE existing."fromCode" = CASE WHEN transition."fromCode" = duplicate_code THEN canonical_code ELSE transition."fromCode" END
          AND existing."toCode" = CASE WHEN transition."toCode" = duplicate_code THEN canonical_code ELSE transition."toCode" END
      );

    DELETE FROM "CustomerStatusTransition" transition
    WHERE (transition."fromCode" = duplicate_code OR transition."toCode" = duplicate_code)
      AND CASE WHEN transition."fromCode" = duplicate_code THEN canonical_code ELSE transition."fromCode" END
        = CASE WHEN transition."toCode" = duplicate_code THEN canonical_code ELSE transition."toCode" END;

    UPDATE "CustomerStatusTransition"
    SET "fromCode" = canonical_code WHERE "fromCode" = duplicate_code;
    UPDATE "CustomerStatusTransition"
    SET "toCode" = canonical_code WHERE "toCode" = duplicate_code;
    DELETE FROM "CustomerStatusDefinition" WHERE "code" = duplicate_code;
  END LOOP;

  UPDATE "CustomerStatusDefinition"
  SET "isActive" = true, "isSystem" = true
  WHERE "code" = canonical_code;
END $$;
