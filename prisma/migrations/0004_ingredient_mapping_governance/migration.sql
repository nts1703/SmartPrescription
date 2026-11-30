BEGIN;

SET LOCAL lock_timeout = '15s';
SET LOCAL statement_timeout = '180s';

CREATE TABLE public.ingredient_mappings (
    id TEXT NOT NULL PRIMARY KEY,
    "sourceIngredientId" TEXT NOT NULL,
    "targetIngredientId" TEXT NOT NULL,
    "dataVersionId" TEXT NOT NULL,
    "matchMethod" TEXT NOT NULL,
    "matchScore" DOUBLE PRECISION,
    "reviewStatus" "ClinicalReviewStatus"
        NOT NULL DEFAULT 'NEEDS_REVIEW',
    "sourceLocator" TEXT NOT NULL,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3)
        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT ingredient_mapping_distinct
    CHECK ("sourceIngredientId" <> "targetIngredientId"),

    CONSTRAINT ingredient_mapping_score_range
    CHECK (
        "matchScore" IS NULL
        OR "matchScore" BETWEEN 0 AND 1
    ),

    CONSTRAINT ingredient_mapping_source_required
    CHECK (btrim("sourceLocator") <> ''),

    CONSTRAINT ingredient_mapping_verified_review
    CHECK (
        "reviewStatus" <> 'VERIFIED'
        OR (
            "reviewedById" IS NOT NULL
            AND "reviewedAt" IS NOT NULL
        )
    ),

    CONSTRAINT "ingredient_mappings_sourceIngredientId_fkey"
    FOREIGN KEY ("sourceIngredientId")
    REFERENCES public.active_ingredients(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,

    CONSTRAINT "ingredient_mappings_targetIngredientId_fkey"
    FOREIGN KEY ("targetIngredientId")
    REFERENCES public.active_ingredients(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,

    CONSTRAINT "ingredient_mappings_dataVersionId_fkey"
    FOREIGN KEY ("dataVersionId")
    REFERENCES public.data_versions(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,

    CONSTRAINT "ingredient_mappings_reviewedById_fkey"
    FOREIGN KEY ("reviewedById")
    REFERENCES public.users(id)
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX ingredient_mapping_unique_pair
ON public.ingredient_mappings (
    "sourceIngredientId",
    "targetIngredientId",
    "dataVersionId"
);

CREATE INDEX ingredient_mapping_target_idx
ON public.ingredient_mappings (
    "targetIngredientId",
    "dataVersionId"
);

CREATE INDEX ingredient_mapping_review_idx
ON public.ingredient_mappings (
    "dataVersionId",
    "reviewStatus"
);

CREATE INDEX ingredient_mapping_reviewer_idx
ON public.ingredient_mappings ("reviewedById");

-- Enforce consistent version for both ingredients.

CREATE FUNCTION public.validate_ingredient_mapping_version()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    PERFORM id FROM public.active_ingredients
    WHERE id IN (
        NEW."sourceIngredientId",
        NEW."targetIngredientId"
    )
    ORDER BY id
    FOR SHARE;

    IF NOT EXISTS (
        SELECT 1
        FROM public.active_ingredients s
        JOIN public.active_ingredients t
          ON t.id = NEW."targetIngredientId"
        WHERE s.id = NEW."sourceIngredientId"
          AND s."dataVersionId" = NEW."dataVersionId"
          AND t."dataVersionId" = NEW."dataVersionId"
    ) THEN
        RAISE EXCEPTION
            'Ingredient mapping version mismatch'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER ingredient_mapping_version_guard
BEFORE INSERT OR UPDATE
ON public.ingredient_mappings
FOR EACH ROW
EXECUTE FUNCTION
public.validate_ingredient_mapping_version();

-- Preserve existing cross-source candidates.
-- No candidate is automatically verified.

INSERT INTO public.ingredient_mappings (
    id,
    "sourceIngredientId",
    "targetIngredientId",
    "dataVersionId",
    "matchMethod",
    "reviewStatus",
    "sourceLocator",
    "reviewNote",
    "createdAt",
    "updatedAt"
)
SELECT
    'sp26map_' || a.id,
    s.id,
    t.id,
    s."dataVersionId",
    replace(a."aliasType", 'DAV_', ''),
    'NEEDS_REVIEW',
    a."sourceLocator",
    'Migrated from legacy alias candidate; not clinically verified.',
    now(),
    now()

FROM public.active_ingredient_aliases a

JOIN public.active_ingredients t
  ON t.id = a."ingredientId"

JOIN public.active_ingredients s
  ON split_part(
       a."sourceLocator",
       '; DDInter:',
       1
     ) = 'DAV candidate:' || s.code
 AND s."dataVersionId" = t."dataVersionId"

JOIN public.data_versions v
  ON v.id = s."dataVersionId"

WHERE a."aliasType" IN (
    'DAV_EXACT_NAME',
    'DAV_ALIAS_CANDIDATE',
    'DAV_CURATED_ALIAS_CANDIDATE'
)
AND s."sourceId" = 'sp26v1_source_dav'
AND t."sourceId" = 'sp26v1_source_ddinter'
AND t."ddinterId" IS NOT NULL
AND a."sourceLocator" =
    'DAV candidate:' || s.code ||
    '; DDInter:' || t."ddinterId"
AND v.status = 'DRAFT';

-- A source ingredient may have several candidates,
-- but at most one verified target per version.

CREATE UNIQUE INDEX ingredient_mapping_one_verified
ON public.ingredient_mappings (
    "sourceIngredientId",
    "dataVersionId"
)
WHERE "reviewStatus" = 'VERIFIED';

ALTER TABLE public.dosage_rules
ADD COLUMN "reviewStatus" "ClinicalReviewStatus"
    NOT NULL DEFAULT 'UNREVIEWED',
ADD COLUMN "reviewNote" TEXT;


ALTER TABLE public.drug_interactions
ADD COLUMN "reviewedById" TEXT;

ALTER TABLE public.drug_interactions
ADD CONSTRAINT "drug_interactions_reviewedById_fkey"
FOREIGN KEY ("reviewedById")
REFERENCES public.users(id)
ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "drug_interactions_reviewedById_idx"
ON public.drug_interactions ("reviewedById");

ALTER TABLE public.drug_interactions
ADD CONSTRAINT "drug_interactions_verified_reviewer_required"
CHECK (
    NOT ("reviewStatus" = 'VERIFIED')
    OR (
        "reviewedById" IS NOT NULL
        AND "reviewedAt" IS NOT NULL
    )
);

ALTER TABLE public.drug_ingredients
ADD COLUMN "reviewedById" TEXT;

ALTER TABLE public.drug_ingredients
ADD CONSTRAINT "drug_ingredients_reviewedById_fkey"
FOREIGN KEY ("reviewedById")
REFERENCES public.users(id)
ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "drug_ingredients_reviewedById_idx"
ON public.drug_ingredients ("reviewedById");

ALTER TABLE public.drug_ingredients
ADD CONSTRAINT "drug_ingredients_verified_reviewer_required"
CHECK (
    NOT ("mappingStatus" = 'VERIFIED')
    OR (
        "reviewedById" IS NOT NULL
        AND "reviewedAt" IS NOT NULL
    )
);

ALTER TABLE public.dosage_rules
ADD COLUMN "reviewedById" TEXT;

ALTER TABLE public.dosage_rules
ADD CONSTRAINT "dosage_rules_reviewedById_fkey"
FOREIGN KEY ("reviewedById")
REFERENCES public.users(id)
ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "dosage_rules_reviewedById_idx"
ON public.dosage_rules ("reviewedById");

ALTER TABLE public.dosage_rules
ADD CONSTRAINT "dosage_rules_verified_reviewer_required"
CHECK (
    NOT ("reviewStatus" = 'VERIFIED')
    OR (
        "reviewedById" IS NOT NULL
        AND "reviewedAt" IS NOT NULL
    )
);

ALTER TABLE public.active_ingredient_aliases
ADD COLUMN "reviewedById" TEXT;

ALTER TABLE public.active_ingredient_aliases
ADD CONSTRAINT "active_ingredient_aliases_reviewedById_fkey"
FOREIGN KEY ("reviewedById")
REFERENCES public.users(id)
ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "active_ingredient_aliases_reviewedById_idx"
ON public.active_ingredient_aliases ("reviewedById");

ALTER TABLE public.active_ingredient_aliases
ADD CONSTRAINT "active_ingredient_aliases_verified_reviewer_required"
CHECK (
    NOT ("isVerified" = true)
    OR (
        "reviewedById" IS NOT NULL
        AND "reviewedAt" IS NOT NULL
    )
);

ALTER TABLE public.drug_clinical_information
ADD COLUMN "reviewedById" TEXT;

ALTER TABLE public.drug_clinical_information
ADD CONSTRAINT "drug_clinical_information_reviewedById_fkey"
FOREIGN KEY ("reviewedById")
REFERENCES public.users(id)
ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "drug_clinical_information_reviewedById_idx"
ON public.drug_clinical_information ("reviewedById");

ALTER TABLE public.drug_clinical_information
ADD CONSTRAINT "drug_clinical_information_verified_reviewer_required"
CHECK (
    NOT ("reviewStatus" = 'VERIFIED')
    OR (
        "reviewedById" IS NOT NULL
        AND "reviewedAt" IS NOT NULL
    )
);

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.ingredient_mappings
        WHERE "reviewStatus" = 'VERIFIED'
    ) THEN
        RAISE EXCEPTION 'Unexpected verified mappings';
    END IF;
END;
$$;

COMMIT;
