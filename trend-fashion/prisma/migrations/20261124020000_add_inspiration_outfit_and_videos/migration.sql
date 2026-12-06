-- AlterTable
ALTER TABLE "Inspiration" ADD COLUMN "note" TEXT;
ALTER TABLE "Inspiration" ADD COLUMN "items" TEXT;
ALTER TABLE "Inspiration" ADD COLUMN "photos" TEXT;
ALTER TABLE "Inspiration" ADD COLUMN "favorite" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Inspiration" ADD COLUMN "disliked" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Inspiration" ADD COLUMN "videos" TEXT;
ALTER TABLE "Inspiration" ADD COLUMN "checkedAt" DATETIME;
