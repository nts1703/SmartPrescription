-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('USER', 'ADMIN');

-- CreateEnum
CREATE TYPE "PrescriptionStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'ANALYZED');

-- CreateEnum
CREATE TYPE "AlertLevel" AS ENUM ('RED', 'YELLOW', 'GREEN', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "AlertType" AS ENUM ('INTERACTION', 'DUPLICATE_INGREDIENT', 'DOSAGE', 'UNKNOWN_DRUG', 'INSUFFICIENT_DATA');

-- CreateEnum
CREATE TYPE "PublicationStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "MatchStatus" AS ENUM ('EXACT', 'FUZZY', 'MANUAL', 'UNMATCHED');

-- CreateEnum
CREATE TYPE "OcrStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "InteractionEvidence" AS ENUM ('INTERACTION_FOUND', 'REVIEWED_NO_INTERACTION', 'NOT_REVIEWED');

-- CreateEnum
CREATE TYPE "FeedbackStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'REJECTED');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name" TEXT,
    "phone" TEXT,
    "role" "Role" NOT NULL DEFAULT 'USER',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "emailVerified" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "profiles" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "relation" TEXT,
    "birthDate" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_reset_tokens" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consents" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "consentType" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawnAt" TIMESTAMP(3),

    CONSTRAINT "consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prescriptions" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "title" TEXT,
    "prescriptionDate" DATE,
    "hospitalName" TEXT,
    "doctorName" TEXT,
    "imageKey" TEXT,
    "status" "PrescriptionStatus" NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "confirmedAt" TIMESTAMP(3),
    "confirmedRevision" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prescriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prescription_items" (
    "id" TEXT NOT NULL,
    "prescriptionId" TEXT NOT NULL,
    "drugId" TEXT,
    "drugNameRaw" TEXT,
    "drugName" TEXT NOT NULL,
    "strengthText" TEXT,
    "dosageForm" TEXT,
    "route" TEXT,
    "dosePerIntake" DECIMAL(14,6),
    "doseUnit" TEXT,
    "frequencyPerDay" DECIMAL(10,4),
    "durationDays" INTEGER,
    "quantity" DECIMAL(14,4),
    "quantityUnit" TEXT,
    "usageText" TEXT,
    "matchStatus" "MatchStatus" NOT NULL DEFAULT 'UNMATCHED',
    "matchScore" DOUBLE PRECISION,
    "fieldConfidence" JSONB,
    "boundingBoxes" JSONB,
    "isConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prescription_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ocr_results" (
    "id" TEXT NOT NULL,
    "prescriptionId" TEXT NOT NULL,
    "engine" TEXT NOT NULL,
    "engineVersion" TEXT,
    "language" TEXT NOT NULL DEFAULT 'vie+eng',
    "status" "OcrStatus" NOT NULL DEFAULT 'PENDING',
    "rawText" TEXT,
    "rawJson" JSONB,
    "extractedFields" JSONB,
    "imageQuality" JSONB,
    "preprocessing" JSONB,
    "confidence" DOUBLE PRECISION,
    "processingMs" INTEGER,
    "errorCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "ocr_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "drugs" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "dataVersionId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameNormalized" TEXT NOT NULL,
    "registrationNumber" TEXT,
    "manufacturer" TEXT,
    "country" TEXT,
    "strengthText" TEXT,
    "dosageForm" TEXT,
    "route" TEXT,
    "releaseType" TEXT,
    "description" TEXT,
    "sourceLocator" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "drugs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "active_ingredients" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "dataVersionId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameNormalized" TEXT NOT NULL,
    "description" TEXT,
    "atcCode" TEXT,
    "sourceLocator" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "active_ingredients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "drug_ingredients" (
    "id" TEXT NOT NULL,
    "drugId" TEXT NOT NULL,
    "ingredientId" TEXT NOT NULL,
    "strengthValue" DECIMAL(14,6),
    "strengthUnit" TEXT,
    "denominatorValue" DECIMAL(14,6),
    "denominatorUnit" TEXT,
    "strengthText" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "drug_ingredients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "drug_aliases" (
    "id" TEXT NOT NULL,
    "drugId" TEXT NOT NULL,
    "alias" TEXT NOT NULL,
    "aliasNormalized" TEXT NOT NULL,
    "aliasType" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "drug_aliases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "drug_interactions" (
    "id" TEXT NOT NULL,
    "ingredientAId" TEXT NOT NULL,
    "ingredientBId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "dataVersionId" TEXT NOT NULL,
    "level" "AlertLevel" NOT NULL DEFAULT 'UNKNOWN',
    "evidence" "InteractionEvidence" NOT NULL DEFAULT 'NOT_REVIEWED',
    "mechanism" TEXT,
    "clinicalEffect" TEXT,
    "recommendation" TEXT,
    "sourceLocator" TEXT,
    "reviewNote" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "drug_interactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dosage_rules" (
    "id" TEXT NOT NULL,
    "ingredientId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "dataVersionId" TEXT NOT NULL,
    "indication" TEXT,
    "route" TEXT NOT NULL,
    "dosageForm" TEXT,
    "population" TEXT,
    "minAgeYears" INTEGER,
    "maxAgeYears" INTEGER,
    "maxSingleDose" DECIMAL(14,6),
    "maxDailyDose" DECIMAL(14,6),
    "doseUnit" TEXT NOT NULL,
    "conditions" JSONB,
    "limitations" TEXT,
    "sourceLocator" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dosage_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "data_sources" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "publisher" TEXT,
    "sourceType" TEXT NOT NULL,
    "url" TEXT,
    "citation" TEXT NOT NULL,
    "edition" TEXT,
    "license" TEXT,
    "publishedAt" TIMESTAMP(3),
    "accessedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "data_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "data_versions" (
    "id" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "description" TEXT,
    "status" "PublicationStatus" NOT NULL DEFAULT 'DRAFT',
    "isCurrent" BOOLEAN NOT NULL DEFAULT false,
    "publishedById" TEXT,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "data_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analysis_results" (
    "id" TEXT NOT NULL,
    "prescriptionId" TEXT NOT NULL,
    "dataVersionId" TEXT NOT NULL,
    "prescriptionRevision" INTEGER NOT NULL,
    "highestLevel" "AlertLevel" NOT NULL DEFAULT 'UNKNOWN',
    "totalIngredients" INTEGER NOT NULL DEFAULT 0,
    "totalPairs" INTEGER NOT NULL DEFAULT 0,
    "evaluatedPairs" INTEGER NOT NULL DEFAULT 0,
    "unknownPairs" INTEGER NOT NULL DEFAULT 0,
    "summary" TEXT,
    "inputSnapshot" JSONB NOT NULL,
    "resultSnapshot" JSONB,
    "engineVersion" TEXT,
    "processingMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "analysis_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analysis_alerts" (
    "id" TEXT NOT NULL,
    "analysisResultId" TEXT NOT NULL,
    "interactionId" TEXT,
    "dosageRuleId" TEXT,
    "type" "AlertType" NOT NULL,
    "level" "AlertLevel" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "recommendation" TEXT,
    "affectedItems" JSONB,
    "evidenceSnapshot" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "analysis_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "changeData" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feedbacks" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "category" TEXT NOT NULL,
    "subject" TEXT,
    "content" TEXT NOT NULL,
    "status" "FeedbackStatus" NOT NULL DEFAULT 'OPEN',
    "response" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "feedbacks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prescription_contexts" (
    "id" TEXT NOT NULL,
    "prescriptionId" TEXT NOT NULL,
    "existingPrescriptionId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prescription_contexts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "profiles_userId_idx" ON "profiles"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "password_reset_tokens_tokenHash_key" ON "password_reset_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "password_reset_tokens_userId_expiresAt_idx" ON "password_reset_tokens"("userId", "expiresAt");

-- CreateIndex
CREATE INDEX "consents_userId_consentType_idx" ON "consents"("userId", "consentType");

-- CreateIndex
CREATE INDEX "prescriptions_profileId_createdAt_idx" ON "prescriptions"("profileId", "createdAt");

-- CreateIndex
CREATE INDEX "prescriptions_status_idx" ON "prescriptions"("status");

-- CreateIndex
CREATE INDEX "prescription_items_prescriptionId_sortOrder_idx" ON "prescription_items"("prescriptionId", "sortOrder");

-- CreateIndex
CREATE INDEX "prescription_items_drugId_idx" ON "prescription_items"("drugId");

-- CreateIndex
CREATE INDEX "ocr_results_prescriptionId_createdAt_idx" ON "ocr_results"("prescriptionId", "createdAt");

-- CreateIndex
CREATE INDEX "drugs_nameNormalized_dataVersionId_idx" ON "drugs"("nameNormalized", "dataVersionId");

-- CreateIndex
CREATE INDEX "drugs_registrationNumber_idx" ON "drugs"("registrationNumber");

-- CreateIndex
CREATE UNIQUE INDEX "drugs_code_dataVersionId_key" ON "drugs"("code", "dataVersionId");

-- CreateIndex
CREATE INDEX "active_ingredients_atcCode_idx" ON "active_ingredients"("atcCode");

-- CreateIndex
CREATE UNIQUE INDEX "active_ingredients_code_dataVersionId_key" ON "active_ingredients"("code", "dataVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "active_ingredients_nameNormalized_dataVersionId_key" ON "active_ingredients"("nameNormalized", "dataVersionId");

-- CreateIndex
CREATE INDEX "drug_ingredients_ingredientId_idx" ON "drug_ingredients"("ingredientId");

-- CreateIndex
CREATE UNIQUE INDEX "drug_ingredients_drugId_ingredientId_key" ON "drug_ingredients"("drugId", "ingredientId");

-- CreateIndex
CREATE INDEX "drug_aliases_aliasNormalized_idx" ON "drug_aliases"("aliasNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "drug_aliases_drugId_aliasNormalized_key" ON "drug_aliases"("drugId", "aliasNormalized");

-- CreateIndex
CREATE INDEX "drug_interactions_ingredientBId_dataVersionId_idx" ON "drug_interactions"("ingredientBId", "dataVersionId");

-- CreateIndex
CREATE INDEX "drug_interactions_dataVersionId_level_idx" ON "drug_interactions"("dataVersionId", "level");

-- CreateIndex
CREATE UNIQUE INDEX "drug_interactions_ingredientAId_ingredientBId_dataVersionId_key" ON "drug_interactions"("ingredientAId", "ingredientBId", "dataVersionId");

-- CreateIndex
CREATE INDEX "dosage_rules_ingredientId_route_dataVersionId_idx" ON "dosage_rules"("ingredientId", "route", "dataVersionId");

-- CreateIndex
CREATE INDEX "data_sources_sourceType_idx" ON "data_sources"("sourceType");

-- CreateIndex
CREATE UNIQUE INDEX "data_versions_version_key" ON "data_versions"("version");

-- CreateIndex
CREATE INDEX "data_versions_status_isCurrent_idx" ON "data_versions"("status", "isCurrent");

-- CreateIndex
CREATE INDEX "analysis_results_prescriptionId_prescriptionRevision_idx" ON "analysis_results"("prescriptionId", "prescriptionRevision");

-- CreateIndex
CREATE INDEX "analysis_results_dataVersionId_idx" ON "analysis_results"("dataVersionId");

-- CreateIndex
CREATE INDEX "analysis_alerts_analysisResultId_level_idx" ON "analysis_alerts"("analysisResultId", "level");

-- CreateIndex
CREATE INDEX "audit_logs_entityType_entityId_idx" ON "audit_logs"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "audit_logs_actorId_createdAt_idx" ON "audit_logs"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "feedbacks_status_createdAt_idx" ON "feedbacks"("status", "createdAt");

-- CreateIndex
CREATE INDEX "prescription_contexts_existingPrescriptionId_idx" ON "prescription_contexts"("existingPrescriptionId");

-- CreateIndex
CREATE UNIQUE INDEX "prescription_contexts_prescriptionId_existingPrescriptionId_key" ON "prescription_contexts"("prescriptionId", "existingPrescriptionId");

-- AddForeignKey
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consents" ADD CONSTRAINT "consents_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescription_items" ADD CONSTRAINT "prescription_items_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "prescriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescription_items" ADD CONSTRAINT "prescription_items_drugId_fkey" FOREIGN KEY ("drugId") REFERENCES "drugs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ocr_results" ADD CONSTRAINT "ocr_results_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "prescriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drugs" ADD CONSTRAINT "drugs_dataVersionId_fkey" FOREIGN KEY ("dataVersionId") REFERENCES "data_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drugs" ADD CONSTRAINT "drugs_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "data_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "active_ingredients" ADD CONSTRAINT "active_ingredients_dataVersionId_fkey" FOREIGN KEY ("dataVersionId") REFERENCES "data_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "active_ingredients" ADD CONSTRAINT "active_ingredients_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "data_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drug_ingredients" ADD CONSTRAINT "drug_ingredients_drugId_fkey" FOREIGN KEY ("drugId") REFERENCES "drugs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drug_ingredients" ADD CONSTRAINT "drug_ingredients_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "active_ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drug_aliases" ADD CONSTRAINT "drug_aliases_drugId_fkey" FOREIGN KEY ("drugId") REFERENCES "drugs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drug_interactions" ADD CONSTRAINT "drug_interactions_ingredientAId_fkey" FOREIGN KEY ("ingredientAId") REFERENCES "active_ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drug_interactions" ADD CONSTRAINT "drug_interactions_ingredientBId_fkey" FOREIGN KEY ("ingredientBId") REFERENCES "active_ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drug_interactions" ADD CONSTRAINT "drug_interactions_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "data_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drug_interactions" ADD CONSTRAINT "drug_interactions_dataVersionId_fkey" FOREIGN KEY ("dataVersionId") REFERENCES "data_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dosage_rules" ADD CONSTRAINT "dosage_rules_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "active_ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dosage_rules" ADD CONSTRAINT "dosage_rules_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "data_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dosage_rules" ADD CONSTRAINT "dosage_rules_dataVersionId_fkey" FOREIGN KEY ("dataVersionId") REFERENCES "data_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_versions" ADD CONSTRAINT "data_versions_publishedById_fkey" FOREIGN KEY ("publishedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analysis_results" ADD CONSTRAINT "analysis_results_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "prescriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analysis_results" ADD CONSTRAINT "analysis_results_dataVersionId_fkey" FOREIGN KEY ("dataVersionId") REFERENCES "data_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analysis_alerts" ADD CONSTRAINT "analysis_alerts_analysisResultId_fkey" FOREIGN KEY ("analysisResultId") REFERENCES "analysis_results"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analysis_alerts" ADD CONSTRAINT "analysis_alerts_interactionId_fkey" FOREIGN KEY ("interactionId") REFERENCES "drug_interactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analysis_alerts" ADD CONSTRAINT "analysis_alerts_dosageRuleId_fkey" FOREIGN KEY ("dosageRuleId") REFERENCES "dosage_rules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feedbacks" ADD CONSTRAINT "feedbacks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescription_contexts" ADD CONSTRAINT "prescription_contexts_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "prescriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescription_contexts" ADD CONSTRAINT "prescription_contexts_existingPrescriptionId_fkey" FOREIGN KEY ("existingPrescriptionId") REFERENCES "prescriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "drug_interactions"
ADD CONSTRAINT "interaction_pair_order"
CHECK ("ingredientAId" < "ingredientBId");

CREATE UNIQUE INDEX "only_one_current_data_version"
ON "data_versions" ("isCurrent")
WHERE "isCurrent" = true;

ALTER TABLE "data_versions"
ADD CONSTRAINT "current_version_published"
CHECK (NOT "isCurrent" OR "status" = 'PUBLISHED');

ALTER TABLE "prescriptions"
ADD CONSTRAINT "valid_confirmation_revision"
CHECK (
    "status" = 'DRAFT'
    OR (
        "confirmedAt" IS NOT NULL
        AND "confirmedRevision" IS NOT NULL
        AND "confirmedRevision" = "revision"
    )
);

ALTER TABLE "prescription_contexts"
ADD CONSTRAINT "no_self_reference"
CHECK ("prescriptionId" <> "existingPrescriptionId");

