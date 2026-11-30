import csv
import json
import hashlib
from pathlib import Path
from collections import Counter, defaultdict
from datetime import datetime

ROOT = Path.cwd()
DATA = ROOT / "data"
PROCESSED = DATA / "processed"
IMPORT = DATA / "import_catalog_v1"

REPORTS = DATA / "reports" / "database_v2_6"

REPORTS.mkdir(parents=True, exist_ok=True)

csv.field_size_limit(10000000)

timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")

result = {
    "stage": "DATABASE_V2_6",
    "sourceModified": False,
    "databaseModified": False,
    "clinicalVerified": False,
    "checks": {},
    "processedFiles": {},
    "rawFiles": {},
    "rawFields": {},
    "drugCoverage": {},
    "mappingCoverage": {},
    "enrichment": {}
}

def log(name, value):

    print(name, json.dumps(
        value,
        ensure_ascii=False
    ), flush=True)

def sha256(path):

    h = hashlib.sha256()

    with path.open("rb") as f:

        for block in iter(
            lambda: f.read(1024 * 1024),
            b""
        ):
            h.update(block)

    return h.hexdigest()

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

def text(value):

    if value is None:
        return ""

    return str(value).strip()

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

def present(value):

    return (
        value is not None
        and value != ""
        and value != []
        and value != {}
        and (
            not isinstance(value, str)
            or bool(value.strip())
        )
    )

# ======================================
# 1. Check immutable import artifacts
# ======================================

print("\n===== VERIFY HISTORICAL IMPORT =====")

manifest = json.loads(
    (IMPORT / "manifest.json").read_text(
        encoding="utf-8-sig"
    )
)

for stage in manifest["stages"]:

    path = IMPORT / stage["file"]

    actual = sha256(path)

    if actual != stage["sha256"]:

        raise RuntimeError(
            "Historical file changed: "
            + stage["file"]
        )

    print("PASS:", stage["file"])

result["checks"]["historicalImport"] = "PASS"

# ======================================
# 2. Inspect processed CSV data
# ======================================

print("\n===== PROCESSED DATA COVERAGE =====")

for path in sorted(PROCESSED.glob("*.csv")):

    coverage = Counter()
    samples = defaultdict(list)

    with path.open(
        encoding="utf-8-sig",
        newline=""
    ) as f:

        reader = csv.DictReader(f)
        columns = reader.fieldnames or []
        total = 0

        for row in reader:

            total += 1

            for key, value in row.items():

                if present(value):

                    coverage[key] += 1

                    if len(samples[key]) < 3:

                        sample = text(value)[:250]

                        if sample not in samples[key]:

                            samples[key].append(sample)

    result["processedFiles"][path.name] = {
        "records": total,
        "columns": columns,
        "coverage": {
            key: {
                "filled": coverage[key],
                "missing": total - coverage[key]
            }
            for key in columns
        },
        "samples": dict(samples)
    }

    print(path.name, "records:", total)

# ======================================
# 3. Compare drugs CSV and imported data
# ======================================

print("\n===== DRUG RECONCILIATION =====")

drugs = read_csv(PROCESSED / "drugs.csv")
staged = read_jsonl(IMPORT / "drug.jsonl")

by_external_id = {}

for row in drugs:

    key = text(row.get("externalId"))

    if not key or key in by_external_id:

        raise RuntimeError(
            "Missing or duplicate DAV external ID"
        )

    by_external_id[key] = row

assert len(drugs) == 55030
assert len(staged) == 55030

fields = [
    "strengthText",
    "dosageForm",
    "route",
    "ingredientTextRaw",
    "manufacturer",
    "country",
    "packaging",
    "registrationCompany",
    "registrationDate",
    "registrationExpiryDate",
    "shelfLife",
    "manufacturerAddress",
    "qualityStandard",
    "previousRegistrationNumber",
    "registrationDecision"
]

coverage = defaultdict(Counter)

enrichment = []
conflicts = []

for old in staged:

    external_id = text(old.get("externalId"))

    source = by_external_id.get(external_id)

    if source is None:

        raise RuntimeError(
            "Missing source: " + external_id
        )

    if text(source.get("code")) != text(old.get("code")):

        raise RuntimeError("DAV code mismatch")

    if (
        text(source.get("registrationNumber"))
        != text(old.get("registrationNumber"))
    ):

        raise RuntimeError("Registration number mismatch")

    changes = {}

    for field in fields:

        original = text(old.get(field))
        candidate = text(source.get(field))

        if original:
            coverage[field]["stagedFilled"] += 1

        if candidate:
            coverage[field]["sourceFilled"] += 1

        if not original and candidate:

            changes[field] = candidate

            coverage[field]["recoverable"] += 1

        elif original and candidate and original != candidate:

            coverage[field]["conflicts"] += 1

            conflicts.append({
                "drugId": old["id"],
                "externalId": external_id,
                "field": field,
                "stagedValue": original,
                "sourceValue": candidate
            })

    if changes:

        enrichment.append({
            "drugId": old["id"],
            "externalId": external_id,
            "sourceFile": "data/processed/drugs.csv",
            "sourceLocator": old.get("sourceLocator"),
            "fields": changes,
            "reviewStatus": "NEEDS_REVIEW"
        })

result["drugCoverage"] = {
    key: dict(value)
    for key, value in coverage.items()
}

result["enrichment"]["drugCandidates"] = len(enrichment)
result["enrichment"]["drugConflicts"] = len(conflicts)

write_jsonl(
    REPORTS / "drug_enrichment_candidates.jsonl",
    enrichment
)

write_jsonl(
    REPORTS / "drug_field_conflicts.jsonl",
    conflicts
)

log("DRUG COVERAGE", result["drugCoverage"])

# ======================================
# 4. Check all 5680 DAV ingredient maps
# ======================================

print("\n===== DAV DDINTER MAPPING COVERAGE =====")

mapping = read_csv(
    PROCESSED / "dav_ddinter_mapping.csv"
)

curated = read_csv(
    PROCESSED / "dav_alias_review.csv"
)

dav = read_csv(
    PROCESSED / "active_ingredient_candidates.csv"
)

dd = read_csv(
    PROCESSED / "ddinter_ingredients.csv"
)

dav_by_code = {
    row["code"]: row
    for row in dav
}

dd_by_id = {
    row["ddinterId"]: row
    for row in dd
}

curated_by_code = {
    row["ingredientCode"]: row
    for row in curated
}

assert len(dav_by_code) == 5680
assert len(dd_by_id) == 1939
assert len(mapping) == 5680

method_counts = Counter()

mapping_candidates = []
unmatched = []
mapping_conflicts = []

seen_codes = set()

for row in mapping:

    code = row["ingredientCode"]

    if code in seen_codes:

        raise RuntimeError(
            "Duplicate mapping source: " + code
        )

    seen_codes.add(code)

    if code not in dav_by_code:

        raise RuntimeError("Unknown DAV code")

    selected = curated_by_code.get(
        code,
        row
    )

    target = text(
        selected.get("ddinterIdCandidate")
    )

    original_target = text(
        row.get("ddinterIdCandidate")
    )

    method = text(
        selected.get("matchMethod")
    ) or "UNSPECIFIED"

    method_counts[method] += 1

    if (
        code in curated_by_code
        and original_target
        and original_target != target
    ):

        mapping_conflicts.append({
            "ingredientCode": code,
            "original": row,
            "curated": selected
        })

        continue

    if not target:

        unmatched.append(row)
        continue

    if target not in dd_by_id:

        raise RuntimeError(
            "Unknown DDInter target: " + target
        )

    mapping_candidates.append({
        "ingredientCode": code,
        "davName": dav_by_code[code]["name"],
        "ddinterIdCandidate": target,
        "ddinterNameCandidate": dd_by_id[target]["name"],
        "matchMethod": method,
        "reviewStatus": "NEEDS_REVIEW",
        "sourceRecord": selected
    })

assert seen_codes == set(dav_by_code)

result["mappingCoverage"] = {
    "davIngredients": len(dav),
    "ddinterIngredients": len(dd),
    "candidateMappings": len(mapping_candidates),
    "unmatched": len(unmatched),
    "conflicts": len(mapping_conflicts),
    "methodCounts": dict(method_counts)
}

write_jsonl(
    REPORTS / "mapping_candidates.jsonl",
    mapping_candidates
)

write_jsonl(
    REPORTS / "mapping_unmatched.jsonl",
    unmatched
)

write_jsonl(
    REPORTS / "mapping_conflicts.jsonl",
    mapping_conflicts
)

log(
    "MAPPING COVERAGE",
    result["mappingCoverage"]
)

# ======================================
# 5. Inspect strength candidates
# ======================================

print("\n===== INGREDIENT STRENGTH COVERAGE =====")

links = read_csv(
    PROCESSED / "drug_ingredient_candidates.csv"
)

strength_counts = Counter()
strength_fields = Counter()
strength_samples = []

for row in links:

    raw = text(row.get("strengthCandidates"))

    if not raw:

        strength_counts["missing"] += 1
        continue

    try:

        candidates = json.loads(raw)

    except json.JSONDecodeError:

        strength_counts["invalidJson"] += 1
        continue

    if not isinstance(candidates, list):

        strength_counts["invalidStructure"] += 1
        continue

    if not candidates:

        strength_counts["empty"] += 1
        continue

    strength_counts["hasCandidates"] += 1

    if len(candidates) == 1:

        strength_counts["singleCandidate"] += 1

    else:

        strength_counts["multipleCandidates"] += 1

    for candidate in candidates:

        if isinstance(candidate, dict):

            for key, value in candidate.items():

                if present(value):

                    strength_fields[key] += 1

    if len(strength_samples) < 30:

        strength_samples.append({
            "drugCode": row.get("drugCode"),
            "ingredientCode": row.get("ingredientCode"),
            "strengthCandidates": candidates
        })

result["enrichment"]["strengthCandidates"] = {
    "totalLinks": len(links),
    "counts": dict(strength_counts),
    "fields": dict(strength_fields),
    "samples": strength_samples
}

log(
    "STRENGTH COUNTS",
    dict(strength_counts)
)

# ======================================
# 6. Inspect document source metadata
# ======================================

print("\n===== DOCUMENT COVERAGE =====")

documents = read_csv(
    PROCESSED / "drug_documents.csv"
)

document_counts = Counter()
document_samples = []

for row in documents:

    document_counts["total"] += 1

    for field in [
        "url",
        "sourceLocator",
        "rawData",
        "title",
        "externalId",
        "documentType"
    ]:

        if present(row.get(field)):

            document_counts[field] += 1

    if len(document_samples) < 15:

        document_samples.append({
            k: text(v)[:500]
            for k, v in row.items()
        })

result["enrichment"]["documents"] = {
    "counts": dict(document_counts),
    "samples": document_samples
}

log(
    "DOCUMENT COUNTS",
    dict(document_counts)
)

# ======================================
# 7. Inspect original raw JSON sources
# ======================================

print("\n===== RAW DATA FIELD DISCOVERY =====")

raw_roots = [
    p for p in DATA.iterdir()
    if p.is_dir()
    and (
        "raw" in p.name.lower()
        or p.name.lower() in ["dav", "ddinter"]
    )
]

raw_fields = Counter()
raw_samples = defaultdict(list)

interesting = (
    "duongdung",
    "hamluong",
    "nongdo",
    "lieudung",
    "baoche",
    "hoatchat",
    "thanhphan",
    "chidinh",
    "chongchidinh",
    "duongdantep",
    "huongdansudung",
    "route",
    "strength",
    "dosage",
    "ingredient",
    "indication",
    "document",
    "contraindication"
)

def walk_json(obj, prefix="", depth=0):

    if depth > 20:

        return

    if isinstance(obj, dict):

        for key, value in obj.items():

            key_path = (
                prefix + "." + key
                if prefix else key
            )

            name = key.casefold()

            if (
                present(value)
                and any(
                    term in name
                    for term in interesting
                )
            ):

                raw_fields[key_path] += 1

                if len(raw_samples[key_path]) < 3:

                    if isinstance(
                        value,
                        (str, int, float, bool)
                    ):

                        sample = text(value)[:400]

                    else:

                        sample = json.dumps(
                            value,
                            ensure_ascii=False
                        )[:400]

                    if sample not in raw_samples[key_path]:

                        raw_samples[key_path].append(
                            sample
                        )

            if isinstance(value, (dict, list)):

                walk_json(
                    value,
                    key_path,
                    depth + 1
                )

    elif isinstance(obj, list):

        for value in obj:

            if isinstance(value, (dict, list)):

                walk_json(
                    value,
                    prefix + "[]",
                    depth + 1
                )

raw_stats = Counter()

for folder in raw_roots:

    for file in sorted(folder.rglob("*")):

        if not file.is_file():
            continue

        raw_stats["files"] += 1
        raw_stats[file.suffix.lower()] += 1

        if file.suffix.lower() != ".json":
            continue

        try:

            obj = json.loads(
                file.read_text(
                    encoding="utf-8-sig"
                )
            )

        except (
            OSError,
            UnicodeError,
            json.JSONDecodeError
        ):

            raw_stats["jsonErrors"] += 1
            continue

        raw_stats["jsonRead"] += 1

        walk_json(obj)

        if raw_stats["jsonRead"] % 100 == 0:

            print(
                "JSON files inspected:",
                raw_stats["jsonRead"],
                flush=True
            )

result["rawFiles"] = dict(raw_stats)

result["rawRoots"] = [
    str(p.relative_to(ROOT))
    for p in raw_roots
]

result["rawFields"] = {
    key: {
        "occurrences": count,
        "samples": raw_samples[key]
    }
    for key, count in raw_fields.items()
}

log("RAW FILE COUNTS", dict(raw_stats))

# ======================================
# 8. Save consolidated report
# ======================================

result["checks"]["historicalRecords"] = "PASS"
result["checks"]["drugIdentity"] = "PASS"
result["checks"]["mappingIdentity"] = "PASS"

result["checks"]["clinicalVerification"] = (
    "NOT_PERFORMED"
)

report = REPORTS / (
    "DB_V2_6_QUALITY_" + timestamp + ".json"
)

report.write_text(
    json.dumps(
        result,
        ensure_ascii=False,
        indent=2
    ),
    encoding="utf-8"
)

print("\n===== FINAL SUMMARY =====")

log("Drug enrichment records", len(enrichment))
log("Drug field conflicts", len(conflicts))
log("Mapping coverage", result["mappingCoverage"])
log("Strength coverage", dict(strength_counts))
log("Document coverage", dict(document_counts))
log("Raw data files", dict(raw_stats))

print("SOURCE DATA UNCHANGED")
print("DATABASE UNCHANGED")
print("QUALITY ANALYSIS COMPLETED")
print("RESULT FILE:", report)