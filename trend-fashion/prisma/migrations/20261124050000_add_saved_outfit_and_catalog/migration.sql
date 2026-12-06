-- CreateTable
CREATE TABLE "SavedOutfit" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "season" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SavedOutfit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CatalogVideo" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "channelTitle" TEXT NOT NULL,
    "publishedAt" DATETIME NOT NULL,
    "gender" TEXT NOT NULL,
    "season" TEXT NOT NULL,
    "fetchedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "CatalogProduct" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "videoId" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "price" INTEGER,
    "url" TEXT NOT NULL,
    CONSTRAINT "CatalogProduct_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "CatalogVideo" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CatalogSync" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "syncedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE INDEX "SavedOutfit_userId_idx" ON "SavedOutfit"("userId");

-- CreateIndex
CREATE INDEX "CatalogVideo_gender_season_idx" ON "CatalogVideo"("gender", "season");

-- CreateIndex
CREATE UNIQUE INDEX "CatalogProduct_videoId_url_key" ON "CatalogProduct"("videoId", "url");
