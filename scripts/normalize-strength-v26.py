import csv
import json
import hashlib

from pathlib import Path
from decimal import Decimal, InvalidOperation
from collections import Counter, defaultdict
from datetime import datetime

ROOT = Path("data")

SOURCE = ROOT / "processed"

IMPORT = ROOT / "import_catalog_v1"

OUTPUT = ROOT / "reports" / "database_v2_6"

OUTPUT.mkdir(parents=True, exist_ok=True)

csv.field_size_limit(10000000)

COUNTS = Counter()

UNITS = {
    "mg": "mg",
    "g": "g",
    "mcg": "mcg",
    "ug": "mcg",
    "\u00b5g": "mcg",
    "\u03bcg": "mcg",
    "kg": "kg",
    "ml": "mL",
    "l": "L",
    "iu": "IU"
}

DENOMINATOR_UNITS = {
    "ml": "mL",
    "l": "L",
    "mg": "mg",
    "g": "g",
    "kg": "kg"
}


def read_csv(path):

    with path.open(
        encoding="utf-8-sig",
        newline=""
    ) as f:

        return list(csv.DictReader(f))


def read_jsonl(path):

    with path.open(
        encoding="utf-8-sig"
    ) as f:

        return [
            json.loads(line)
            for line in f
            if line.strip()
        ]


def write_jsonl(path, rows):

    with path.open(
        "w",
        encoding="utf-8",
        newline="\n"
    ) as f:

        for row in rows:

            f.write(json.dumps(
                row,
                ensure_ascii=False,
                allow_nan=False
            ) + "\n")


def text(value):

    return "" if value is None else str(value).strip()


def positive_decimal(value):

    if not text(value):
        return None

    try:

        number = Decimal(
            text(value).replace(",", ".")
        )

    except InvalidOperation:

        return None

    if not number.is_finite() or number <= 0:

        return None

    if number >= Decimal("100000000"):

        return None

    if number != number.quantize(
        Decimal("0.000001")
    ):

        return None

    return format(number, "f")


def normalize_strength(candidates):

    if not isinstance(candidates, list):

        return None, "INVALID_STRUCTURE"

    if len(candidates) != 1:

        return None, "AMBIGUOUS_OR_MISSING"

    value = candidates[0]

    if not isinstance(value, dict):

        return None, "INVALID_CANDIDATE"

    amount = positive_decimal(
        value.get("value")
    )

    if amount is None:

        return None, "INVALID_AMOUNT"

    unit = UNITS.get(
        text(value.get("unit")).casefold()
    )

    if unit is None:

        return None, "UNSUPPORTED_UNIT"

    denominator_value = text(
        value.get("denominatorValue")
    )

    denominator_unit = text(
        value.get("denominatorUnit")
    )

    if bool(denominator_value) != bool(denominator_unit):

        return None, "INCOMPLETE_DENOMINATOR"

    denominator = None
    normalized_denominator_unit = None

    if denominator_value:

        denominator = positive_decimal(
            denominator_value
        )

        normalized_denominator_unit = (
            DENOMINATOR_UNITS.get(
                denominator_unit.casefold()
            )
        )

        if (
            denominator is None or
            normalized_denominator_unit is None
        ):

            return None, "INVALID_DENOMINATOR"

    raw = text(value.get("raw"))

    if not raw:

        return None, "MISSING_SOURCE_TEXT"

    return {
        "strengthValue": amount,
        "strengthUnit": unit,
        "denominatorValue": denominator,
        "denominatorUnit": normalized_denominator_unit,
        "sourceText": raw
    }, None


def find_artifact(required, forbidden=()):

    matches = []

    for path in IMPORT.glob("*.jsonl"):

        with path.open(
            encoding="utf-8-sig"
        ) as f:

            first = next(
                (line for line in f if line.strip()),
                None
            )

        if first is None:

            continue

        sample = json.loads(first)

        if (
            all(k in sample for k in required)
            and not any(k in sample for k in forbidden)
        ):

            matches.append(path)

    if len(matches) != 1:

        raise RuntimeError(
            "Unexpected artifacts: "
            + str(required)
            + " "
            + str(matches)
        )

    print("PASS: Artifact", matches[0].name)

    return read_jsonl(matches[0])


def verify_manifest():

    manifest = json.loads(
        (IMPORT / "manifest.json").read_text(
            encoding="utf-8-sig"
        )
    )

    for stage in manifest["stages"]:

        path = IMPORT / stage["file"]

        actual = hashlib.sha256(
            path.read_bytes()
        ).hexdigest()

        if actual != stage["sha256"]:

            raise RuntimeError(
                "Historical artifact changed: "
                + path.name
            )

    print("PASS: Historical manifest preserved")


def main():

    verify_manifest()

    print("\n===== READ ORIGINAL CATALOG =====")

    drugs = find_artifact([
        "id",
        "code",
        "externalId",
        "registrationNumber"
    ])

    dav_ingredients = read_jsonl(
        IMPORT / "dav_ing.jsonl"
    )

    ddinter_ingredients = read_jsonl(
        IMPORT / "dd_ing.jsonl"
    )

    assert len(dav_ingredients) == 5680
    assert len(ddinter_ingredients) == 1939

    ingredients = dav_ingredients + ddinter_ingredients

    assert len(ingredients) == 7619

    assert len({
        row["id"] for row in ingredients
    }) == 7619

    assert len({
        row["code"] for row in ingredients
    }) == 7619

    print("PASS: DAV ingredients:", len(dav_ingredients))
    print("PASS: DDInter ingredients:", len(ddinter_ingredients))
    print("PASS: Total ingredients:", len(ingredients))

    links = find_artifact([
        "id",
        "drugId",
        "ingredientId"
    ])

    documents = find_artifact([
        "id",
        "drugId",
        "documentType",
        "sourceLocator"
    ])

    assert len(drugs) == 55030

    assert len(ingredients) == 7619

    assert len(links) == 59816

    assert len(documents) == 16799

    drug_ids = {
        row["code"]: row["id"]
        for row in drugs
    }

    ingredient_ids = {
        row["code"]: row["id"]
        for row in ingredients
    }

    print("\n===== NORMALIZE STRENGTH =====")

    source_links = read_csv(
        SOURCE / "drug_ingredient_candidates.csv"
    )

    groups = defaultdict(list)

    for row in source_links:

        drug_id = drug_ids.get(
            row["drugCode"]
        )

        ingredient_id = ingredient_ids.get(
            row["ingredientCode"]
        )

        if not drug_id or not ingredient_id:

            COUNTS["missingIdentity"] += 1
            continue

        groups[
            (drug_id, ingredient_id)
        ].append(row)

    accepted = []
    review = []

    for link in links:

        COUNTS["totalLinks"] += 1

        key = (
            link["drugId"],
            link["ingredientId"]
        )

        rows = groups.get(key, [])

        if len(rows) != 1:

            reason = "AMBIGUOUS_OR_MISSING_SOURCE"

            COUNTS[reason] += 1

            review.append({
                "id": link["id"],
                "reason": reason
            })

            continue

        row = rows[0]

        try:

            candidates = json.loads(
                row.get("strengthCandidates") or "[]"
            )

        except json.JSONDecodeError:

            candidates = None

        value, reason = normalize_strength(
            candidates
        )

        flags = text(row.get("flags"))

        if flags:

            reason = "SOURCE_REQUIRES_REVIEW"

        if reason:

            COUNTS[reason] += 1

            review.append({
                "id": link["id"],
                "reason": reason,
                "flags": flags,
                "sourceRecord": row
            })

            continue

        accepted.append({
            "id": link["id"],
            "drugId": link["drugId"],
            "ingredientId": link["ingredientId"],
            "strengthValue": value["strengthValue"],
            "strengthUnit": value["strengthUnit"],
            "denominatorValue": value["denominatorValue"],
            "denominatorUnit": value["denominatorUnit"],
            "sourceText": value["sourceText"],
            "reviewStatus": "NEEDS_REVIEW",
            "sourceFile": "drug_ingredient_candidates.csv"
        })

        COUNTS["normalizedCandidates"] += 1

    print("\n===== RESTORE DOCUMENT METADATA =====")

    source_docs = read_csv(
        SOURCE / "drug_documents.csv"
    )

    document_index = defaultdict(list)

    for row in source_docs:

        drug_id = drug_ids.get(row["drugCode"])

        if not drug_id:

            COUNTS["documentMissingDrug"] += 1
            continue

        key = (
            drug_id,
            row["documentType"],
            row["sourceLocator"]
        )

        document_index[key].append(row)

    restored_docs = []
    document_review = []

    for doc in documents:

        key = (
            doc["drugId"],
            doc["documentType"],
            doc["sourceLocator"]
        )

        rows = document_index.get(key, [])

        if len(rows) != 1:

            COUNTS["documentAmbiguousSource"] += 1

            document_review.append({
                "id": doc["id"],
                "reason": "AMBIGUOUS_SOURCE"
            })

            continue

        row = rows[0]

        try:

            raw = json.loads(row["rawData"])

        except (
            KeyError,
            TypeError,
            json.JSONDecodeError
        ):

            COUNTS["documentInvalidMetadata"] += 1
            continue

        if (
            not isinstance(raw, dict)
            or raw.get("duongDanTep") != doc["sourceLocator"]
        ):

            COUNTS["documentLocatorMismatch"] += 1
            continue

        restored_docs.append({
            "id": doc["id"],
            "drugId": doc["drugId"],
            "sourceLocator": doc["sourceLocator"],
            "rawData": raw,
            "sourceFile": "drug_documents.csv"
        })

        COUNTS["documentMetadataCandidates"] += 1

    print("\n===== SAVE OUTPUT =====")

    write_jsonl(
        OUTPUT / "normalized_strength_v26.jsonl",
        accepted
    )

    write_jsonl(
        OUTPUT / "strength_review_v26.jsonl",
        review
    )

    write_jsonl(
        OUTPUT / "document_metadata_v26.jsonl",
        restored_docs
    )

    write_jsonl(
        OUTPUT / "document_review_v26.jsonl",
        document_review
    )

    report = {
        "stage": "V2_6_ENRICHMENT_PREPARATION",
        "counts": dict(COUNTS),
        "historicalImportUnchanged": True,
        "sourceDataUnchanged": True,
        "databaseModified": False,
        "clinicalVerified": False,
        "sampleStrength": accepted[:10],
        "sampleReview": review[:10],
        "sampleDocuments": restored_docs[:3]
    }

    timestamp = datetime.now().strftime(
        "%Y%m%d_%H%M%S"
    )

    report_path = OUTPUT / (
        "DB_V2_6_ENRICHMENT_" +
        timestamp +
        ".json"
    )

    report_path.write_text(
        json.dumps(
            report,
            ensure_ascii=False,
            indent=2
        ),
        encoding="utf-8"
    )

    print(json.dumps(
        dict(COUNTS),
        indent=2
    ))

    print("DATABASE UNCHANGED")
    print("SOURCE DATA UNCHANGED")
    print("RESULT FILE:", report_path)


if __name__ == "__main__":

    main()