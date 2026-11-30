BEGIN;

SET LOCAL lock_timeout = '15s';
SET LOCAL statement_timeout = '180s';

CREATE TYPE "MedicationUsageStatus" AS ENUM (
    'ACTIVE',
    'STOPPED',
    'COMPLETED',
    'UNKNOWN'
);

CREATE TABLE public.guest_sessions (
    id TEXT NOT NULL PRIMARY KEY,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3)
        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastActivityAt" TIMESTAMP(3)
        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consentVersion" TEXT,
    "consentAcceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT guest_token_hash_format
    CHECK ("tokenHash" ~ '^[0-9a-f]{64}$'),

    CONSTRAINT guest_session_expiration_valid
    CHECK (
        "expiresAt" > "createdAt"
        AND "expiresAt" <=
            "createdAt" + INTERVAL '24 hours'
    ),

    CONSTRAINT guest_activity_time_valid
    CHECK (
        "lastActivityAt" >= "createdAt"
        AND "lastActivityAt" <= "expiresAt"
    ),

    CONSTRAINT guest_consent_valid
    CHECK (
        (
            "consentVersion" IS NULL
            AND "consentAcceptedAt" IS NULL
        )
        OR (
            "consentVersion" IS NOT NULL
            AND btrim("consentVersion") <> ''
            AND "consentAcceptedAt" IS NOT NULL
            AND "consentAcceptedAt" >= "createdAt"
            AND "consentAcceptedAt" <= "expiresAt"
        )
    ),

    CONSTRAINT guest_revocation_time_valid
    CHECK (
        "revokedAt" IS NULL
        OR "revokedAt" >= "createdAt"
    )
);

CREATE UNIQUE INDEX "guest_sessions_tokenHash_key"
ON public.guest_sessions ("tokenHash");

CREATE INDEX "guest_sessions_expiresAt_idx"
ON public.guest_sessions ("expiresAt");

CREATE INDEX "guest_sessions_lastActivityAt_idx"
ON public.guest_sessions ("lastActivityAt");

ALTER TABLE public.prescriptions
ALTER COLUMN "profileId" DROP NOT NULL;

ALTER TABLE public.prescriptions
ADD COLUMN "guestSessionId" TEXT;

ALTER TABLE public.prescriptions
ADD CONSTRAINT "prescriptions_guestSessionId_fkey"
FOREIGN KEY ("guestSessionId")
REFERENCES public.guest_sessions(id)
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE public.prescriptions
ADD CONSTRAINT prescription_exactly_one_owner
CHECK (
    (
        "profileId" IS NOT NULL
        AND "guestSessionId" IS NULL
    )
    OR (
        "profileId" IS NULL
        AND "guestSessionId" IS NOT NULL
    )
);

CREATE INDEX "prescriptions_guestSessionId_createdAt_idx"
ON public.prescriptions (
    "guestSessionId",
    "createdAt"
);

-- Ownership transfers are not supported.

CREATE FUNCTION public.guard_prescription_owner()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW."profileId" IS DISTINCT FROM OLD."profileId"
       OR NEW."guestSessionId"
          IS DISTINCT FROM OLD."guestSessionId"
    THEN
        RAISE EXCEPTION
            'Prescription ownership cannot be changed'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER prescription_owner_guard
BEFORE UPDATE OF "profileId", "guestSessionId"
ON public.prescriptions
FOR EACH ROW
EXECUTE FUNCTION public.guard_prescription_owner();

ALTER TABLE public.prescription_items
ADD COLUMN "usageStatus" "MedicationUsageStatus"
NOT NULL DEFAULT 'UNKNOWN';

CREATE INDEX "prescription_items_prescriptionId_usageStatus_idx"
ON public.prescription_items (
    "prescriptionId",
    "usageStatus"
);

CREATE TABLE public.prescription_context_items (
    id TEXT NOT NULL PRIMARY KEY,
    "contextId" TEXT NOT NULL,
    "prescriptionItemId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3)
        NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prescription_context_items_contextId_fkey"
    FOREIGN KEY ("contextId")
    REFERENCES public.prescription_contexts(id)
    ON DELETE CASCADE ON UPDATE CASCADE,

    CONSTRAINT "prescription_context_items_prescriptionItemId_fkey"
    FOREIGN KEY ("prescriptionItemId")
    REFERENCES public.prescription_items(id)
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX
"prescription_context_items_contextId_prescriptionItemId_key"
ON public.prescription_context_items (
    "contextId",
    "prescriptionItemId"
);

CREATE INDEX
"prescription_context_items_prescriptionItemId_idx"
ON public.prescription_context_items (
    "prescriptionItemId"
);

-- Historical contexts must belong to the same profile.

CREATE FUNCTION public.guard_prescription_context()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN

        IF NEW."prescriptionId"
           IS DISTINCT FROM OLD."prescriptionId"
           OR NEW."existingPrescriptionId"
           IS DISTINCT FROM OLD."existingPrescriptionId"
        THEN
            RAISE EXCEPTION
                'Context ownership cannot be changed'
                USING ERRCODE = '23514';
        END IF;

    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.prescriptions a
        JOIN public.prescriptions b
          ON b.id = NEW."existingPrescriptionId"
        WHERE a.id = NEW."prescriptionId"
          AND a.id <> b.id
          AND a."profileId" IS NOT NULL
          AND a."profileId" = b."profileId"
          AND a."guestSessionId" IS NULL
          AND b."guestSessionId" IS NULL
          AND b.status <> 'DRAFT'
          AND b."confirmedRevision" = b.revision
    ) THEN
        RAISE EXCEPTION
            'Invalid historical prescription context'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER prescription_context_owner_guard
BEFORE INSERT OR UPDATE
ON public.prescription_contexts
FOR EACH ROW
EXECUTE FUNCTION public.guard_prescription_context();

-- Only confirmed ACTIVE items from the selected
-- historical prescription may be inserted.

CREATE FUNCTION public.guard_context_item()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.prescription_contexts c
        JOIN public.prescription_items i
          ON i.id = NEW."prescriptionItemId"
        JOIN public.prescriptions p
          ON p.id = i."prescriptionId"
        WHERE c.id = NEW."contextId"
          AND i."prescriptionId" =
              c."existingPrescriptionId"
          AND i."usageStatus" = 'ACTIVE'
          AND i."isConfirmed" = true
          AND p.status <> 'DRAFT'
          AND p."confirmedRevision" = p.revision
    ) THEN
        RAISE EXCEPTION
            'Invalid selected medication'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER prescription_context_item_guard
BEFORE INSERT OR UPDATE
ON public.prescription_context_items
FOR EACH ROW
EXECUTE FUNCTION public.guard_context_item();

-- Prevent moving a medication to another prescription.

CREATE FUNCTION public.guard_item_parent()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW."prescriptionId"
       IS DISTINCT FROM OLD."prescriptionId"
    THEN
        RAISE EXCEPTION
            'Medication parent cannot be changed'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER prescription_item_parent_guard
BEFORE UPDATE OF "prescriptionId"
ON public.prescription_items
FOR EACH ROW
EXECUTE FUNCTION public.guard_item_parent();

COMMIT;
