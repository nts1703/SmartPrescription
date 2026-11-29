BEGIN;

-- CreateEnum
CREATE TYPE "IngredientMappingStatus" AS ENUM ('UNMAPPED', 'PARTIAL', 'MAPPED', 'NEEDS_REVIEW', 'VERIFIED');

-- CreateEnum
CREATE TYPE "DataImportStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'PARTIAL', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DrugDocumentType" AS ENUM ('PACKAGE_INSERT', 'PRODUCT_LABEL', 'REGISTRATION_DOCUMENT', 'PRODUCT_MONOGRAPH', 'OTHER');

-- CreateEnum
CREATE TYPE "ClinicalReviewStatus" AS ENUM ('UNREVIEWED', 'NEEDS_REVIEW', 'VERIFIED', 'REJECTED');

-- AlterTable
ALTER TABLE "active_ingredients" ADD COLUMN     "ddinterId" TEXT,
ADD COLUMN     "rxcui" TEXT;

-- AlterTable
ALTER TABLE "drug_ingredients" ADD COLUMN     "ingredientNameRaw" TEXT,
ADD COLUMN     "mappingScore" DOUBLE PRECISION,
ADD COLUMN     "mappingStatus" "IngredientMappingStatus" NOT NULL DEFAULT 'UNMAPPED',
ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "substanceForm" TEXT;

-- AlterTable
ALTER TABLE "drugs" ADD COLUMN     "externalId" TEXT,
ADD COLUMN     "ingredientMappingStatus" "IngredientMappingStatus" NOT NULL DEFAULT 'UNMAPPED',
ADD COLUMN     "ingredientTextRaw" TEXT,
ADD COLUMN     "isExpired" BOOLEAN,
ADD COLUMN     "isWithdrawn" BOOLEAN,
ADD COLUMN     "manufacturerAddress" TEXT,
ADD COLUMN     "packaging" TEXT,
ADD COLUMN     "previousRegistrationNumber" TEXT,
ADD COLUMN     "qualityStandard" TEXT,
ADD COLUMN     "rawData" JSONB,
ADD COLUMN     "registrationCompany" TEXT,
ADD COLUMN     "registrationDate" DATE,
ADD COLUMN     "registrationDecision" TEXT,
ADD COLUMN     "registrationExpiryDate" DATE,
ADD COLUMN     "shelfLife" TEXT;

-- CreateTable
CREATE TABLE "active_ingredient_aliases" (
    "id" TEXT NOT NULL,
    "ingredientId" TEXT NOT NULL,
    "sourceId" TEXT,
    "alias" TEXT NOT NULL,
    "aliasNormalized" TEXT NOT NULL,
    "aliasType" TEXT,
    "language" TEXT,
    "sourceLocator" TEXT,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "active_ingredient_aliases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "drug_documents" (
    "id" TEXT NOT NULL,
    "drugId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "externalId" TEXT,
    "documentType" "DrugDocumentType" NOT NULL DEFAULT 'OTHER',
    "title" TEXT,
    "url" TEXT,
    "storageKey" TEXT,
    "mimeType" TEXT,
    "language" TEXT,
    "checksum" TEXT,
    "sourceLocator" TEXT,
    "publishedAt" TIMESTAMP(3),
    "accessedAt" TIMESTAMP(3),
    "rawData" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "drug_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "data_import_batches" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "dataVersionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" "DataImportStatus" NOT NULL DEFAULT 'PENDING',
    "sourceFile" TEXT,
    "sourceChecksum" TEXT,
    "totalRecords" INTEGER NOT NULL DEFAULT 0,
    "processedRecords" INTEGER NOT NULL DEFAULT 0,
    "insertedRecords" INTEGER NOT NULL DEFAULT 0,
    "updatedRecords" INTEGER NOT NULL DEFAULT 0,
    "skippedRecords" INTEGER NOT NULL DEFAULT 0,
    "duplicateRecords" INTEGER NOT NULL DEFAULT 0,
    "failedRecords" INTEGER NOT NULL DEFAULT 0,
    "reviewRecords" INTEGER NOT NULL DEFAULT 0,
    "checkpoint" JSONB,
    "statistics" JSONB,
    "errorSummary" JSONB,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "data_import_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "drug_clinical_information" (
    "id" TEXT NOT NULL,
    "drugId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "pharmacodynamics" TEXT,
    "pharmacokinetics" TEXT,
    "indications" TEXT,
    "contraindications" TEXT,
    "adverseEffects" TEXT,
    "warnings" TEXT,
    "precautions" TEXT,
    "dosageInstructions" TEXT,
    "interactionText" TEXT,
    "pregnancy" TEXT,
    "lactation" TEXT,
    "pediatricUse" TEXT,
    "geriatricUse" TEXT,
    "renalImpairment" TEXT,
    "hepaticImpairment" TEXT,
    "overdose" TEXT,
    "storageConditions" TEXT,
    "sourceLocator" TEXT,
    "language" TEXT,
    "reviewStatus" "ClinicalReviewStatus" NOT NULL DEFAULT 'UNREVIEWED',
    "reviewNote" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "rawData" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "drug_clinical_information_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "active_ingredient_aliases_aliasNormalized_idx" ON "active_ingredient_aliases"("aliasNormalized");

-- CreateIndex
CREATE INDEX "active_ingredient_aliases_isVerified_idx" ON "active_ingredient_aliases"("isVerified");

-- CreateIndex
CREATE INDEX "active_ingredient_aliases_sourceId_idx" ON "active_ingredient_aliases"("sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "active_ingredient_aliases_ingredientId_aliasNormalized_key" ON "active_ingredient_aliases"("ingredientId", "aliasNormalized");

-- CreateIndex
CREATE INDEX "drug_documents_drugId_documentType_idx" ON "drug_documents"("drugId", "documentType");

-- CreateIndex
CREATE INDEX "drug_documents_sourceId_idx" ON "drug_documents"("sourceId");

-- CreateIndex
CREATE INDEX "drug_documents_checksum_idx" ON "drug_documents"("checksum");

-- CreateIndex
CREATE INDEX "data_import_batches_sourceId_createdAt_idx" ON "data_import_batches"("sourceId", "createdAt");

-- CreateIndex
CREATE INDEX "data_import_batches_dataVersionId_status_idx" ON "data_import_batches"("dataVersionId", "status");

-- CreateIndex
CREATE INDEX "data_import_batches_status_createdAt_idx" ON "data_import_batches"("status", "createdAt");

-- CreateIndex
CREATE INDEX "drug_clinical_information_drugId_idx" ON "drug_clinical_information"("drugId");

-- CreateIndex
CREATE INDEX "drug_clinical_information_sourceId_idx" ON "drug_clinical_information"("sourceId");

-- CreateIndex
CREATE INDEX "drug_clinical_information_reviewStatus_idx" ON "drug_clinical_information"("reviewStatus");

-- CreateIndex
CREATE INDEX "active_ingredients_rxcui_idx" ON "active_ingredients"("rxcui");

-- CreateIndex
CREATE INDEX "active_ingredients_ddinterId_idx" ON "active_ingredients"("ddinterId");

-- CreateIndex
CREATE INDEX "drug_ingredients_mappingStatus_idx" ON "drug_ingredients"("mappingStatus");

-- CreateIndex
CREATE INDEX "drugs_previousRegistrationNumber_idx" ON "drugs"("previousRegistrationNumber");

-- CreateIndex
CREATE INDEX "drugs_ingredientMappingStatus_idx" ON "drugs"("ingredientMappingStatus");

-- CreateIndex
CREATE INDEX "drugs_registrationExpiryDate_idx" ON "drugs"("registrationExpiryDate");

-- CreateIndex
CREATE UNIQUE INDEX "drugs_sourceId_externalId_dataVersionId_key" ON "drugs"("sourceId", "externalId", "dataVersionId");

-- AddForeignKey
ALTER TABLE "active_ingredient_aliases" ADD CONSTRAINT "active_ingredient_aliases_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "active_ingredients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "active_ingredient_aliases" ADD CONSTRAINT "active_ingredient_aliases_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "data_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drug_documents" ADD CONSTRAINT "drug_documents_drugId_fkey" FOREIGN KEY ("drugId") REFERENCES "drugs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drug_documents" ADD CONSTRAINT "drug_documents_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "data_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_import_batches" ADD CONSTRAINT "data_import_batches_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "data_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_import_batches" ADD CONSTRAINT "data_import_batches_dataVersionId_fkey" FOREIGN KEY ("dataVersionId") REFERENCES "data_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drug_clinical_information" ADD CONSTRAINT "drug_clinical_information_drugId_fkey" FOREIGN KEY ("drugId") REFERENCES "drugs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drug_clinical_information" ADD CONSTRAINT "drug_clinical_information_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "data_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
