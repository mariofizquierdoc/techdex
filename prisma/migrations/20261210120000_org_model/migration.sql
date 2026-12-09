-- CreateTable
CREATE TABLE "Branch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL
);

-- Existing locations need a branch: put them in Guayaquil (head office).
INSERT INTO "Branch" ("id", "name") SELECT 'branch_guayaquil', 'Guayaquil' WHERE EXISTS (SELECT 1 FROM "Location");

-- CreateTable
CREATE TABLE "Department" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Assignment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "itemId" TEXT NOT NULL,
    "personId" TEXT,
    "departmentId" TEXT,
    "jobTitle" TEXT,
    "locationId" TEXT,
    "startedAt" DATETIME NOT NULL,
    "endedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Assignment_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Assignment_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Assignment_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Assignment_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Assignment" ("createdAt", "endedAt", "id", "itemId", "jobTitle", "locationId", "personId", "startedAt") SELECT "createdAt", "endedAt", "id", "itemId", "jobTitle", "locationId", "personId", "startedAt" FROM "Assignment";
DROP TABLE "Assignment";
ALTER TABLE "new_Assignment" RENAME TO "Assignment";
CREATE INDEX "Assignment_itemId_endedAt_idx" ON "Assignment"("itemId", "endedAt");
CREATE INDEX "Assignment_personId_endedAt_idx" ON "Assignment"("personId", "endedAt");
CREATE INDEX "Assignment_departmentId_endedAt_idx" ON "Assignment"("departmentId", "endedAt");
CREATE TABLE "new_Category" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "tagCounter" INTEGER NOT NULL DEFAULT 0
);
-- Existing categories get a prefix: known names map to their usual prefix, others to C1, C2...
INSERT INTO "new_Category" ("id", "name", "prefix")
SELECT "id", "name",
  CASE "name"
    WHEN 'Laptop' THEN 'LT' WHEN 'Desktop' THEN 'DT' WHEN 'Monitor' THEN 'MN' WHEN 'Phone' THEN 'PH'
    WHEN 'Tablet' THEN 'TB' WHEN 'Peripheral' THEN 'PE' WHEN 'Networking' THEN 'NW' WHEN 'Other' THEN 'OT'
    ELSE 'C' || (SELECT COUNT(*) FROM "Category" c2 WHERE c2."id" <= "Category"."id")
  END
FROM "Category";
DROP TABLE "Category";
ALTER TABLE "new_Category" RENAME TO "Category";
CREATE UNIQUE INDEX "Category_name_key" ON "Category"("name");
CREATE UNIQUE INDEX "Category_prefix_key" ON "Category"("prefix");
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
    "ownership" TEXT NOT NULL DEFAULT 'OWNED',
    "attachedToId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Item_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Item_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Item_attachedToId_fkey" FOREIGN KEY ("attachedToId") REFERENCES "Item" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Item" ("assetTag", "brand", "categoryId", "condition", "createdAt", "description", "id", "invoiceNumber", "locationId", "model", "purchasePriceCents", "purchasedAt", "serialNumber", "specs", "status", "updatedAt", "warrantyExpiresAt") SELECT "assetTag", "brand", "categoryId", "condition", "createdAt", "description", "id", "invoiceNumber", "locationId", "model", "purchasePriceCents", "purchasedAt", "serialNumber", "specs", "status", "updatedAt", "warrantyExpiresAt" FROM "Item";
DROP TABLE "Item";
ALTER TABLE "new_Item" RENAME TO "Item";
CREATE UNIQUE INDEX "Item_assetTag_key" ON "Item"("assetTag");
CREATE UNIQUE INDEX "Item_serialNumber_key" ON "Item"("serialNumber");
CREATE INDEX "Item_status_idx" ON "Item"("status");
CREATE INDEX "Item_categoryId_idx" ON "Item"("categoryId");
CREATE INDEX "Item_locationId_idx" ON "Item"("locationId");
CREATE INDEX "Item_warrantyExpiresAt_idx" ON "Item"("warrantyExpiresAt");
CREATE INDEX "Item_attachedToId_idx" ON "Item"("attachedToId");
CREATE TABLE "new_Location" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    CONSTRAINT "Location_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Location" ("id", "name", "branchId") SELECT "id", "name", 'branch_guayaquil' FROM "Location";
DROP TABLE "Location";
ALTER TABLE "new_Location" RENAME TO "Location";
CREATE UNIQUE INDEX "Location_branchId_name_key" ON "Location"("branchId", "name");
CREATE TABLE "new_Person" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "jobTitle" TEXT,
    "departmentId" TEXT,
    "branchId" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Person_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Person_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Person" ("active", "createdAt", "email", "id", "jobTitle", "name") SELECT "active", "createdAt", "email", "id", "jobTitle", "name" FROM "Person";
DROP TABLE "Person";
ALTER TABLE "new_Person" RENAME TO "Person";
CREATE UNIQUE INDEX "Person_email_key" ON "Person"("email");
CREATE INDEX "Person_departmentId_idx" ON "Person"("departmentId");
CREATE INDEX "Person_branchId_idx" ON "Person"("branchId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "Branch_name_key" ON "Branch"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Department_name_key" ON "Department"("name");

