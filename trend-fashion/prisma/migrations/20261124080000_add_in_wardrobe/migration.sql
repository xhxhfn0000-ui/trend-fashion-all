-- AlterTable
ALTER TABLE "PurchaseItem" ADD COLUMN "inWardrobe" BOOLEAN NOT NULL DEFAULT false;

-- 지금까지는 모든 구매내역이 옷장에 있었으므로 그대로 둔다.
UPDATE "PurchaseItem" SET "inWardrobe" = true;
