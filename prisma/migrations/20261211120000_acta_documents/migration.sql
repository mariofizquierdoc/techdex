-- AlterTable
ALTER TABLE "Person" ADD COLUMN "nationalId" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN "jobTitle" TEXT;

-- CreateTable
CREATE TABLE "CompanySettings" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT DEFAULT 1,
    "legalName" TEXT NOT NULL,
    "ruc" TEXT,
    "address" TEXT,
    "city" TEXT,
    "itContact" TEXT,
    "letterheadPath" TEXT,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Acta" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "type" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "issuedAt" DATETIME NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "signedPath" TEXT,
    "signedName" TEXT,
    "signedMime" TEXT,
    "signedSize" INTEGER,
    "signedAt" DATETIME,
    "signedById" TEXT,
    CONSTRAINT "Acta_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Acta_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Acta_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Acta_signedById_fkey" FOREIGN KEY ("signedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ActaItem" (
    "actaId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    PRIMARY KEY ("actaId", "itemId"),
    CONSTRAINT "ActaItem_actaId_fkey" FOREIGN KEY ("actaId") REFERENCES "Acta" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ActaItem_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Counter" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" INTEGER NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "Acta_number_key" ON "Acta"("number");

-- CreateIndex
CREATE INDEX "Acta_personId_idx" ON "Acta"("personId");

-- CreateIndex
CREATE INDEX "Acta_signedAt_idx" ON "Acta"("signedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Acta_assignmentId_type_key" ON "Acta"("assignmentId", "type");

-- CreateIndex
CREATE INDEX "ActaItem_itemId_idx" ON "ActaItem"("itemId");

-- CreateIndex
CREATE UNIQUE INDEX "Person_nationalId_key" ON "Person"("nationalId");

