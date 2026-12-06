-- AlterTable
ALTER TABLE "Inspiration" ADD COLUMN "coreNo" INTEGER;

-- 이미 저장한 세트에 만든 순서대로 번호를 붙인다.
UPDATE "Inspiration" SET "coreNo" = (
  SELECT "n" FROM (
    SELECT "id", ROW_NUMBER() OVER (PARTITION BY "userId" ORDER BY "createdAt") AS "n"
    FROM "Inspiration" WHERE "kind" = 'outfit' AND "items" LIKE '%clothKey%'
  ) AS "t" WHERE "t"."id" = "Inspiration"."id"
) WHERE "kind" = 'outfit' AND "items" LIKE '%clothKey%';
