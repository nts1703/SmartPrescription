BEGIN;

SET LOCAL lock_timeout = '15s';
SET LOCAL statement_timeout = '180s';

LOCK TABLE public.data_versions
IN SHARE MODE;

LOCK TABLE public.drug_interactions
IN SHARE ROW EXCLUSIVE MODE;

-- Verify the exact audited draft.

DO $$
DECLARE
    total_count bigint;
    green_count bigint;
    invalid_count bigint;
BEGIN

    IF NOT EXISTS (
        SELECT 1
        FROM public.data_versions
        WHERE id = 'sp26v1_version'
          AND version =
            'smartprescription-catalog-20261129-draft-v1'
          AND status = 'DRAFT'
          AND "isCurrent" = false
    ) THEN
        RAISE EXCEPTION 'Expected draft not found';
    END IF;

    SELECT COUNT(*)
    INTO total_count
    FROM public.drug_interactions
    WHERE "dataVersionId" = 'sp26v1_version'
      AND "sourceId" = 'sp26v1_source_ddinter';

    IF total_count <> 160235 THEN
        RAISE EXCEPTION
            'Unexpected interaction count: %',
            total_count;
    END IF;

    SELECT COUNT(*)
    INTO green_count
    FROM public.drug_interactions
    WHERE "dataVersionId" = 'sp26v1_version'
      AND level = 'GREEN';

    IF green_count <> 6833 THEN
        RAISE EXCEPTION
            'Unexpected GREEN count: %',
            green_count;
    END IF;

    SELECT COUNT(*)
    INTO invalid_count
    FROM public.drug_interactions
    WHERE "dataVersionId" = 'sp26v1_version'
      AND (
          "sourceId" <> 'sp26v1_source_ddinter'
          OR "reviewedAt" IS NOT NULL
          OR "reviewNote" IS NULL
          OR "reviewNote" NOT LIKE
             'DDInter source severity:%'
          OR (
              level = 'GREEN'
              AND (
                  evidence <> 'INTERACTION_FOUND'
                  OR "reviewNote" NOT LIKE
                     'DDInter source severity: Minor;%'
              )
          )
      );

    IF invalid_count <> 0 THEN
        RAISE EXCEPTION
            'Unexpected source or review records: %',
            invalid_count;
    END IF;

END $$;

-- Add structured source severity and review status.

ALTER TABLE public.drug_interactions
ADD COLUMN "sourceSeverity" TEXT,
ADD COLUMN "reviewStatus" "ClinicalReviewStatus"
    NOT NULL DEFAULT 'UNREVIEWED';

-- Restore source severity from existing source notes.

UPDATE public.drug_interactions
SET
    "sourceSeverity" = btrim(
        substring(
            "reviewNote"
            FROM 'DDInter source severity: ([^;]+);'
        )
    ),
    "reviewStatus" = 'NEEDS_REVIEW',
    "updatedAt" = now()
WHERE "dataVersionId" = 'sp26v1_version'
  AND "sourceId" = 'sp26v1_source_ddinter';

-- Verify the recovered source severity.

DO $$
BEGIN

    IF EXISTS (
        SELECT 1
        FROM public.drug_interactions
        WHERE "dataVersionId" = 'sp26v1_version'
          AND (
              "sourceSeverity" IS NULL
              OR lower("sourceSeverity") NOT IN (
                  'major',
                  'moderate',
                  'minor',
                  'unknown'
              )
              OR level::text <> CASE
                  lower("sourceSeverity")
                  WHEN 'major' THEN 'RED'
                  WHEN 'moderate' THEN 'YELLOW'
                  WHEN 'minor' THEN 'GREEN'
                  WHEN 'unknown' THEN 'UNKNOWN'
              END
              OR evidence::text <> CASE
                  WHEN lower("sourceSeverity") = 'unknown'
                  THEN 'NOT_REVIEWED'
                  ELSE 'INTERACTION_FOUND'
              END
          )
    ) THEN
        RAISE EXCEPTION
            'Source severity validation failed';
    END IF;

END $$;

-- Minor interactions are YELLOW candidates, never GREEN.

UPDATE public.drug_interactions
SET
    level = 'YELLOW',
    "updatedAt" = now()
WHERE "dataVersionId" = 'sp26v1_version'
  AND "sourceId" = 'sp26v1_source_ddinter'
  AND level = 'GREEN'
  AND lower("sourceSeverity") = 'minor'
  AND evidence = 'INTERACTION_FOUND';

-- GREEN requires explicit reviewed evidence.

ALTER TABLE public.drug_interactions
ADD CONSTRAINT interaction_green_requires_review
CHECK (
    level <> 'GREEN'
    OR (
        evidence = 'REVIEWED_NO_INTERACTION'
        AND "reviewStatus" = 'VERIFIED'
        AND "reviewedAt" IS NOT NULL
        AND "sourceLocator" IS NOT NULL
        AND btrim("sourceLocator") <> ''
    )
);

ALTER TABLE public.drug_interactions
ADD CONSTRAINT interaction_verified_requires_review_date
CHECK (
    "reviewStatus" <> 'VERIFIED'
    OR "reviewedAt" IS NOT NULL
);

-- Verify expected final state.

DO $$
DECLARE
    total_count bigint;
    red_count bigint;
    yellow_count bigint;
    green_count bigint;
    unknown_count bigint;
    verified_count bigint;
BEGIN

    SELECT
        COUNT(*),
        COUNT(*) FILTER (WHERE level = 'RED'),
        COUNT(*) FILTER (WHERE level = 'YELLOW'),
        COUNT(*) FILTER (WHERE level = 'GREEN'),
        COUNT(*) FILTER (WHERE level = 'UNKNOWN'),
        COUNT(*) FILTER (
            WHERE "reviewStatus" = 'VERIFIED'
        )
    INTO
        total_count,
        red_count,
        yellow_count,
        green_count,
        unknown_count,
        verified_count
    FROM public.drug_interactions
    WHERE "dataVersionId" = 'sp26v1_version';

    IF total_count <> 160235
       OR red_count <> 26914
       OR yellow_count <> 103508
       OR green_count <> 0
       OR unknown_count <> 29813
       OR verified_count <> 0
    THEN
        RAISE EXCEPTION
            'Final interaction distribution mismatch';
    END IF;

END $$;

COMMIT;
