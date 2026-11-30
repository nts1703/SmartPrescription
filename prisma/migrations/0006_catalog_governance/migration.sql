BEGIN;

SET LOCAL lock_timeout = '15s';
SET LOCAL statement_timeout = '180s';

-- 1. Strength integrity

ALTER TABLE public.drug_ingredients
ADD CONSTRAINT drug_ingredient_positive_strength
CHECK (
    "strengthValue" IS NULL
    OR "strengthValue" > 0
);

ALTER TABLE public.drug_ingredients
ADD CONSTRAINT drug_ingredient_strength_unit_required
CHECK (
    "strengthValue" IS NULL
    OR (
        "strengthUnit" IS NOT NULL
        AND btrim("strengthUnit") <> ''
    )
);

ALTER TABLE public.drug_ingredients
ADD CONSTRAINT drug_ingredient_denominator_valid
CHECK (
    (
        "denominatorValue" IS NULL
        AND "denominatorUnit" IS NULL
    )
    OR (
        "denominatorValue" IS NOT NULL
        AND "denominatorValue" > 0
        AND "denominatorUnit" IS NOT NULL
        AND btrim("denominatorUnit") <> ''
        AND "strengthValue" IS NOT NULL
    )
);

-- 2. Dosage rule integrity

ALTER TABLE public.dosage_rules
ADD CONSTRAINT dosage_rule_age_valid
CHECK (
    ("minAgeYears" IS NULL OR "minAgeYears" >= 0)
    AND
    ("maxAgeYears" IS NULL OR "maxAgeYears" >= 0)
    AND
    (
        "minAgeYears" IS NULL
        OR "maxAgeYears" IS NULL
        OR "minAgeYears" <= "maxAgeYears"
    )
);

ALTER TABLE public.dosage_rules
ADD CONSTRAINT dosage_rule_positive_limits
CHECK (
    ("maxSingleDose" IS NULL OR "maxSingleDose" > 0)
    AND
    ("maxDailyDose" IS NULL OR "maxDailyDose" > 0)
);

ALTER TABLE public.dosage_rules
ADD CONSTRAINT dosage_rule_limits_consistent
CHECK (
    "maxSingleDose" IS NULL
    OR "maxDailyDose" IS NULL
    OR "maxSingleDose" <= "maxDailyDose"
);

ALTER TABLE public.dosage_rules
ADD CONSTRAINT dosage_rule_verified_complete
CHECK (
    "reviewStatus" <> 'VERIFIED'
    OR (
        "sourceLocator" IS NOT NULL
        AND btrim("sourceLocator") <> ''
        AND btrim(route) <> ''
        AND btrim("doseUnit") <> ''
        AND (
            "maxSingleDose" IS NOT NULL
            OR "maxDailyDose" IS NOT NULL
        )
    )
);

-- 3. Reviewer authorization

CREATE FUNCTION public.guard_catalog_reviewer()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    row_data JSONB;
    reviewer_id TEXT;
    reviewer_valid BOOLEAN;
    requires_review BOOLEAN;
BEGIN
    row_data := to_jsonb(NEW);

    requires_review :=
        coalesce(
            row_data->>'reviewStatus' = 'VERIFIED',
            false
        )
        OR coalesce(
            row_data->>'mappingStatus' = 'VERIFIED',
            false
        )
        OR coalesce(
            row_data->>'isVerified' = 'true',
            false
        );

    reviewer_id := row_data->>'reviewedById';

    IF requires_review THEN

        IF reviewer_id IS NULL THEN
            RAISE EXCEPTION 'Reviewer required'
            USING ERRCODE = '23514';
        END IF;

        SELECT
            role = 'ADMIN'
            AND "isActive" = true
        INTO reviewer_valid
        FROM public.users
        WHERE id = reviewer_id
        FOR SHARE;

        IF reviewer_valid IS DISTINCT FROM true THEN
            RAISE EXCEPTION 'Invalid catalog reviewer'
            USING ERRCODE = '23514';
        END IF;

    END IF;

    RETURN NEW;
END;
$$;

CREATE FUNCTION public.guard_versioned_catalog()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    old_data JSONB;
    new_data JSONB;
    old_version TEXT;
    new_version TEXT;
    parent_version TEXT;
    related_version TEXT;
    version_status TEXT;
    v TEXT;
BEGIN

    IF TG_OP <> 'INSERT' THEN
        old_data := to_jsonb(OLD);
    END IF;

    IF TG_OP <> 'DELETE' THEN
        new_data := to_jsonb(NEW);
    END IF;

    -- Resolve catalog version through parent records.

    IF TG_OP <> 'INSERT' THEN

        old_version := old_data->>'dataVersionId';

        IF old_version IS NULL THEN

            IF old_data ? 'drugId' THEN

                SELECT "dataVersionId"
                INTO old_version
                FROM public.drugs
                WHERE id = old_data->>'drugId';

            ELSIF old_data ? 'ingredientId' THEN

                SELECT "dataVersionId"
                INTO old_version
                FROM public.active_ingredients
                WHERE id = old_data->>'ingredientId';

            END IF;

        END IF;

    END IF;

    IF TG_OP <> 'DELETE' THEN

        new_version := new_data->>'dataVersionId';

        IF new_version IS NULL THEN

            IF new_data ? 'drugId' THEN

                SELECT "dataVersionId"
                INTO new_version
                FROM public.drugs
                WHERE id = new_data->>'drugId';

            ELSIF new_data ? 'ingredientId' THEN

                SELECT "dataVersionId"
                INTO new_version
                FROM public.active_ingredients
                WHERE id = new_data->>'ingredientId';

            END IF;

        END IF;

        IF new_version IS NULL THEN
            RAISE EXCEPTION 'Catalog version required'
            USING ERRCODE = '23514';
        END IF;

        -- Validate cross-version relationships.

        FOREACH v IN ARRAY ARRAY[
            'ingredientId',
            'ingredientAId',
            'ingredientBId',
            'sourceIngredientId',
            'targetIngredientId'
        ]
        LOOP

            IF new_data->>v IS NOT NULL THEN

                SELECT "dataVersionId"
                INTO related_version
                FROM public.active_ingredients
                WHERE id = new_data->>v;

                IF related_version
                   IS DISTINCT FROM new_version THEN

                    RAISE EXCEPTION
                        'Cross-version ingredient relationship'
                    USING ERRCODE = '23514';

                END IF;

            END IF;

        END LOOP;

        IF new_data->>'drugId' IS NOT NULL THEN

            SELECT "dataVersionId"
            INTO parent_version
            FROM public.drugs
            WHERE id = new_data->>'drugId';

            IF parent_version
               IS DISTINCT FROM new_version THEN

                RAISE EXCEPTION
                    'Cross-version drug relationship'
                USING ERRCODE = '23514';

            END IF;

        END IF;

    END IF;

    -- Disallow moving an existing record to another version.

    IF TG_OP = 'UPDATE'
       AND old_version IS DISTINCT FROM new_version THEN

        RAISE EXCEPTION 'Catalog version cannot be changed'
        USING ERRCODE = '23514';

    END IF;

    -- Lock the version during modification.

    FOR v IN
        SELECT DISTINCT x
        FROM unnest(
            ARRAY[old_version,new_version]
        ) AS t(x)
        WHERE x IS NOT NULL
        ORDER BY x
    LOOP

        SELECT status::text
        INTO version_status
        FROM public.data_versions
        WHERE id = v
        FOR SHARE;

        IF version_status IS NULL
           OR version_status NOT IN (
               'DRAFT','IN_REVIEW'
           ) THEN

            RAISE EXCEPTION
                'Published or archived catalog is immutable'
            USING ERRCODE = '23514';

        END IF;

    END LOOP;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$$;

-- 4. Protect published version metadata.

CREATE FUNCTION public.guard_data_version()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    publisher_valid BOOLEAN;
BEGIN

    IF TG_OP = 'DELETE' THEN

        IF OLD.status IN ('PUBLISHED','ARCHIVED') THEN

            RAISE EXCEPTION
                'Published catalog version cannot be deleted'
            USING ERRCODE = '23514';

        END IF;

        RETURN OLD;

    END IF;

    IF TG_OP = 'INSERT'
       AND NEW.status <> 'DRAFT' THEN

        RAISE EXCEPTION
            'New catalog must begin as DRAFT'
        USING ERRCODE = '23514';

    END IF;

    IF TG_OP = 'UPDATE' THEN

        IF OLD.status = 'ARCHIVED' THEN

            RAISE EXCEPTION 'Archived version is immutable'
            USING ERRCODE = '23514';

        END IF;

        IF OLD.status = 'PUBLISHED' THEN

            IF NEW.status <> 'ARCHIVED'
               OR NEW."isCurrent" = true
               OR (
                   to_jsonb(NEW) -
                   ARRAY['status','isCurrent','updatedAt']
               ) IS DISTINCT FROM (
                   to_jsonb(OLD) -
                   ARRAY['status','isCurrent','updatedAt']
               ) THEN

                RAISE EXCEPTION
                    'Published version may only be archived'
                USING ERRCODE = '23514';

            END IF;

        ELSIF NEW.status = 'PUBLISHED'
              AND OLD.status <> 'IN_REVIEW' THEN

            RAISE EXCEPTION
                'Catalog must enter IN_REVIEW before publication'
            USING ERRCODE = '23514';

        ELSIF NEW.status = 'ARCHIVED' THEN

            RAISE EXCEPTION
                'Only published versions may be archived'
            USING ERRCODE = '23514';

        END IF;

    END IF;

    IF NEW.status = 'PUBLISHED' THEN

        IF NEW."publishedAt" IS NULL
           OR NEW."publishedById" IS NULL THEN

            RAISE EXCEPTION 'Publication metadata required'
            USING ERRCODE = '23514';

        END IF;

        SELECT role = 'ADMIN' AND "isActive"
        INTO publisher_valid
        FROM public.users
        WHERE id = NEW."publishedById"
        FOR SHARE;

        IF publisher_valid IS DISTINCT FROM true THEN

            RAISE EXCEPTION 'Invalid publisher'
            USING ERRCODE = '23514';

        END IF;

    END IF;

    RETURN NEW;

END;
$$;

CREATE TRIGGER data_version_governance_guard
BEFORE INSERT OR UPDATE OR DELETE
ON public.data_versions
FOR EACH ROW
EXECUTE FUNCTION public.guard_data_version();

-- 5. Analysis integrity

ALTER TABLE public.analysis_results
ADD CONSTRAINT analysis_pair_counts_valid
CHECK (
    "totalIngredients" >= 0
    AND "totalPairs" >= 0
    AND "evaluatedPairs" >= 0
    AND "unknownPairs" >= 0
    AND "evaluatedPairs" <= "totalPairs"
    AND "unknownPairs" <= "totalPairs"
);

CREATE FUNCTION public.guard_analysis_alert_version()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    result_version TEXT;
    rule_version TEXT;
BEGIN

    SELECT "dataVersionId"
    INTO result_version
    FROM public.analysis_results
    WHERE id = NEW."analysisResultId";

    IF NEW."interactionId" IS NOT NULL THEN

        SELECT "dataVersionId"
        INTO rule_version
        FROM public.drug_interactions
        WHERE id = NEW."interactionId";

        IF result_version
           IS DISTINCT FROM rule_version THEN

            RAISE EXCEPTION
                'Interaction version mismatch'
            USING ERRCODE = '23514';

        END IF;

    END IF;

    IF NEW."dosageRuleId" IS NOT NULL THEN

        SELECT "dataVersionId"
        INTO rule_version
        FROM public.dosage_rules
        WHERE id = NEW."dosageRuleId";

        IF result_version
           IS DISTINCT FROM rule_version THEN

            RAISE EXCEPTION
                'Dosage rule version mismatch'
            USING ERRCODE = '23514';

        END IF;

    END IF;

    RETURN NEW;

END;
$$;

CREATE TRIGGER analysis_alert_version_guard
BEFORE INSERT OR UPDATE
ON public.analysis_alerts
FOR EACH ROW
EXECUTE FUNCTION public.guard_analysis_alert_version();


CREATE TRIGGER drugs_version_guard
BEFORE INSERT OR UPDATE OR DELETE
ON public.drugs
FOR EACH ROW
EXECUTE FUNCTION public.guard_versioned_catalog();

CREATE TRIGGER active_ingredients_version_guard
BEFORE INSERT OR UPDATE OR DELETE
ON public.active_ingredients
FOR EACH ROW
EXECUTE FUNCTION public.guard_versioned_catalog();

CREATE TRIGGER drug_ingredients_version_guard
BEFORE INSERT OR UPDATE OR DELETE
ON public.drug_ingredients
FOR EACH ROW
EXECUTE FUNCTION public.guard_versioned_catalog();

CREATE TRIGGER drug_aliases_version_guard
BEFORE INSERT OR UPDATE OR DELETE
ON public.drug_aliases
FOR EACH ROW
EXECUTE FUNCTION public.guard_versioned_catalog();

CREATE TRIGGER active_ingredient_aliases_version_guard
BEFORE INSERT OR UPDATE OR DELETE
ON public.active_ingredient_aliases
FOR EACH ROW
EXECUTE FUNCTION public.guard_versioned_catalog();

CREATE TRIGGER drug_interactions_version_guard
BEFORE INSERT OR UPDATE OR DELETE
ON public.drug_interactions
FOR EACH ROW
EXECUTE FUNCTION public.guard_versioned_catalog();

CREATE TRIGGER ingredient_mappings_version_guard
BEFORE INSERT OR UPDATE OR DELETE
ON public.ingredient_mappings
FOR EACH ROW
EXECUTE FUNCTION public.guard_versioned_catalog();

CREATE TRIGGER dosage_rules_version_guard
BEFORE INSERT OR UPDATE OR DELETE
ON public.dosage_rules
FOR EACH ROW
EXECUTE FUNCTION public.guard_versioned_catalog();

CREATE TRIGGER drug_documents_version_guard
BEFORE INSERT OR UPDATE OR DELETE
ON public.drug_documents
FOR EACH ROW
EXECUTE FUNCTION public.guard_versioned_catalog();

CREATE TRIGGER drug_clinical_information_version_guard
BEFORE INSERT OR UPDATE OR DELETE
ON public.drug_clinical_information
FOR EACH ROW
EXECUTE FUNCTION public.guard_versioned_catalog();

CREATE TRIGGER data_import_batches_version_guard
BEFORE INSERT OR UPDATE OR DELETE
ON public.data_import_batches
FOR EACH ROW
EXECUTE FUNCTION public.guard_versioned_catalog();

CREATE TRIGGER drug_ingredients_reviewer_guard
BEFORE INSERT OR UPDATE
ON public.drug_ingredients
FOR EACH ROW
EXECUTE FUNCTION public.guard_catalog_reviewer();

CREATE TRIGGER active_ingredient_aliases_reviewer_guard
BEFORE INSERT OR UPDATE
ON public.active_ingredient_aliases
FOR EACH ROW
EXECUTE FUNCTION public.guard_catalog_reviewer();

CREATE TRIGGER drug_interactions_reviewer_guard
BEFORE INSERT OR UPDATE
ON public.drug_interactions
FOR EACH ROW
EXECUTE FUNCTION public.guard_catalog_reviewer();

CREATE TRIGGER ingredient_mappings_reviewer_guard
BEFORE INSERT OR UPDATE
ON public.ingredient_mappings
FOR EACH ROW
EXECUTE FUNCTION public.guard_catalog_reviewer();

CREATE TRIGGER dosage_rules_reviewer_guard
BEFORE INSERT OR UPDATE
ON public.dosage_rules
FOR EACH ROW
EXECUTE FUNCTION public.guard_catalog_reviewer();

CREATE TRIGGER drug_clinical_information_reviewer_guard
BEFORE INSERT OR UPDATE
ON public.drug_clinical_information
FOR EACH ROW
EXECUTE FUNCTION public.guard_catalog_reviewer();

COMMIT;
