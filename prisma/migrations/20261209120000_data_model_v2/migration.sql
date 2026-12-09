-- AlterTable
ALTER TABLE "Person" ADD COLUMN "jobTitle" TEXT;

-- CreateTable
CREATE TABLE "Location" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "Assignment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "itemId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "jobTitle" TEXT,
    "locationId" TEXT,
    "startedAt" DATETIME NOT NULL,
    "endedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Assignment_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Assignment_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Assignment_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Item" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "assetTag" TEXT NOT NULL,
    "serialNumber" TEXT,
    "categoryId" TEXT NOT NULL,
    "brand" TEXT,
    "model" TEXT,
    "description" TEXT NOT NULL,
    "specs" JSONB,
    "condition" TEXT,
    "status" TEXT NOT NULL DEFAULT 'IN_STORAGE',
    "purchasePriceCents" INTEGER,
    "purchasedAt" DATETIME,
    "invoiceNumber" TEXT,
    "warrantyExpiresAt" DATETIME,
    "locationId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Item_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Item_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Item" ("assetTag", "brand", "categoryId", "condition", "createdAt", "description", "id", "model", "purchasePriceCents", "purchasedAt", "serialNumber", "status", "updatedAt") SELECT "assetTag", "brand", "categoryId", "notes", "createdAt", "description", "id", "model", "purchasePriceCents", "purchasedAt", "serialNumber", "status", "updatedAt" FROM "Item";
DROP TABLE "Item";
ALTER TABLE "new_Item" RENAME TO "Item";
CREATE UNIQUE INDEX "Item_assetTag_key" ON "Item"("assetTag");
CREATE UNIQUE INDEX "Item_serialNumber_key" ON "Item"("serialNumber");
CREATE INDEX "Item_status_idx" ON "Item"("status");
CREATE INDEX "Item_categoryId_idx" ON "Item"("categoryId");
CREATE INDEX "Item_locationId_idx" ON "Item"("locationId");
CREATE INDEX "Item_warrantyExpiresAt_idx" ON "Item"("warrantyExpiresAt");
CREATE TABLE "new_ItemEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "itemId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "occurredAt" DATETIME NOT NULL,
    "personId" TEXT,
    "assignmentId" TEXT,
    "locationId" TEXT,
    "notes" TEXT,
    "costCents" INTEGER,
    "fromStatus" TEXT,
    "toStatus" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ItemEvent_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ItemEvent_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ItemEvent_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ItemEvent_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ItemEvent_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_ItemEvent" ("createdAt", "createdById", "fromStatus", "id", "itemId", "notes", "occurredAt", "personId", "toStatus", "type") SELECT "createdAt", "createdById", "fromStatus", "id", "itemId", "notes", "occurredAt", "personId", "toStatus", "type" FROM "ItemEvent";
DROP TABLE "ItemEvent";
ALTER TABLE "new_ItemEvent" RENAME TO "ItemEvent";
CREATE INDEX "ItemEvent_itemId_occurredAt_idx" ON "ItemEvent"("itemId", "occurredAt");
CREATE INDEX "ItemEvent_personId_idx" ON "ItemEvent"("personId");
CREATE INDEX "ItemEvent_assignmentId_idx" ON "ItemEvent"("assignmentId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "Location_name_key" ON "Location"("name");

-- CreateIndex
CREATE INDEX "Assignment_itemId_endedAt_idx" ON "Assignment"("itemId", "endedAt");

-- CreateIndex
CREATE INDEX "Assignment_personId_endedAt_idx" ON "Assignment"("personId", "endedAt");

