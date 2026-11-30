import csv
import json
import re
import time
import unicodedata

from pathlib import Path
from collections import Counter, defaultdict
from difflib import get_close_matches
from datetime import datetime

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data/raw/ddinter"
OUT = ROOT / "data/processed"
REPORTS = ROOT / "data/reports"

START = time.time()

OUT.mkdir(parents=True, exist_ok=True)
REPORTS.mkdir(parents=True, exist_ok=True)

csv.field_size_limit(10_000_000)

def clean(value):
    value = unicodedata.normalize(
        "NFC", str(value or "")
    )
    return re.sub(r"\s+", " ", value).strip()

def norm(value):
    return clean(value).casefold()

def read_csv(path):
    with path.open(
        "r", encoding="utf-8-sig", newline=""
    ) as f:
        yield from csv.DictReader(f)

def write_csv(path, rows, fields):
    tmp = path.with_suffix(".csv.tmp")

    with tmp.open(
        "w", encoding="utf-8-sig", newline=""
    ) as f:
        writer = csv.DictWriter(
            f,
            fieldnames=fields,
            extrasaction="ignore"
        )
        writer.writeheader()
        writer.writerows(rows)

    tmp.replace(path)

LEVEL_MAP = {
    "major": "RED",
    "moderate": "YELLOW",
    "minor": "YELLOW",
    "unknown": "UNKNOWN"
}

LEVEL_RANK = {
    "UNKNOWN": 0,
    "GREEN": 1,
    "YELLOW": 2,
    "RED": 3
}

EXPECTED_CODES = [
    "A", "B", "D", "H",
    "L", "P", "R", "V"
]

files = [
    RAW / f"ddinter_downloads_code_{code}.csv"
    for code in EXPECTED_CODES
]

for path in files:
    if not path.exists():
        raise FileNotFoundError(path)

stats = Counter()
raw_levels = Counter()
file_statistics = {}

drug_names = defaultdict(Counter)
pairs = {}
invalid_rows = []

required_columns = {
    "DDInterID_A",
    "Drug_A",
    "DDInterID_B",
    "Drug_B",
    "Level"
}

print("\n========== MERGE DDINTER ==========")

for path in files:

    file_count = 0

    for line_number, row in enumerate(
        read_csv(path), start=2
    ):

        if not required_columns.issubset(row):
            raise RuntimeError(
                f"Invalid columns: {path.name}"
            )

        stats["rawRecords"] += 1
        file_count += 1

        a = clean(row["DDInterID_A"])
        b = clean(row["DDInterID_B"])

        name_a = clean(row["Drug_A"])
        name_b = clean(row["Drug_B"])

        original_level = clean(row["Level"])
        level = LEVEL_MAP.get(norm(original_level))

        raw_levels[original_level] += 1

        reason = ""

        if not a or not b:
            reason = "MISSING_DDINTER_ID"

        elif not name_a or not name_b:
            reason = "MISSING_DRUG_NAME"

        elif level is None:
            reason = "UNRECOGNIZED_LEVEL"

        elif a == b:
            reason = "SELF_INTERACTION"

        if reason:
            invalid_rows.append({
                **row,
                "sourceFile": path.name,
                "lineNumber": line_number,
                "reason": reason
            })

            stats["invalidRecords"] += 1
            continue

        drug_names[a][name_a] += 1
        drug_names[b][name_b] += 1

        key = tuple(sorted((a, b)))

        if key not in pairs:

            pairs[key] = {
                "levels": set(),
                "originalLevels": set(),
                "sources": set(),
                "occurrences": 0
            }

        else:
            stats["duplicatePairRows"] += 1

        entry = pairs[key]

        entry["levels"].add(level)
        entry["originalLevels"].add(original_level)
        entry["sources"].add(path.name)
        entry["occurrences"] += 1

    file_statistics[path.name] = file_count

    print(f"{path.name}: {file_count:,}")

if stats["rawRecords"] != 222383:
    raise RuntimeError(
        "Unexpected DDInter raw record count"
    )

if stats["rawRecords"] != (
    len(pairs)
    + stats["duplicatePairRows"]
    + stats["invalidRecords"]
):
    raise RuntimeError("DDInter count mismatch")

print("\n========== BUILD DRUG DICTIONARY ==========")

dd_drugs = {}
name_index = defaultdict(set)
name_conflicts = []

for dd_id, names in sorted(drug_names.items()):

    preferred = names.most_common(1)[0][0]

    normalized_names = {
        norm(name) for name in names
    }

    conflict = len(normalized_names) > 1

    dd_drugs[dd_id] = {
        "ddinterId": dd_id,
        "name": preferred,
        "nameNormalized": norm(preferred),
        "nameVariants": json.dumps(
            sorted(names), ensure_ascii=False
        ),
        "nameConflict": conflict
    }

    for name in names:
        name_index[norm(name)].add(dd_id)

    if conflict:
        name_conflicts.append({
            "ddinterId": dd_id,
            "preferredName": preferred,
            "nameVariants": json.dumps(
                sorted(names), ensure_ascii=False
            )
        })

print("Unique DDInter IDs:", len(dd_drugs))

print("\n========== NORMALIZE INTERACTIONS ==========")

interactions = []
conflicts = []
unique_levels = Counter()

for (a, b), entry in sorted(pairs.items()):

    levels = entry["levels"]

    selected = max(
        levels,
        key=lambda level: LEVEL_RANK[level]
    )

    conflict = len({norm(x) for x in entry["originalLevels"]}) > 1

    if conflict:
        stats["levelConflictPairs"] += 1

    # Conflicting source levels are not automatically
    # resolved into a verified clinical result.

    row = {
        "ddinterIdA": a,
        "ddinterIdB": b,
        "drugA": dd_drugs[a]["name"],
        "drugB": dd_drugs[b]["name"],
        "level": (
            "UNKNOWN" if conflict else selected
        ),
        "highestReportedLevel": selected,
        "originalLevels": "|".join(
            sorted(entry["originalLevels"])
        ),
        "levelConflict": conflict,
        "evidence": (
            "NOT_REVIEWED"
            if conflict or selected == "UNKNOWN"
            else "INTERACTION_FOUND"
        ),
        "sourceFiles": "|".join(
            sorted(entry["sources"])
        ),
        "sourceLocator": (
            f"DDInter:{a}:{b}"
        ),
        "occurrences": entry["occurrences"],
        "mechanism": "",
        "clinicalEffect": "",
        "recommendation": ""
    }

    interactions.append(row)
    unique_levels[row["level"]] += 1

    if conflict:
        conflicts.append(row)

print("Unique interaction pairs:", len(interactions))
print("Duplicate pair rows:", stats["duplicatePairRows"])
print("Conflicting pairs:", len(conflicts))

# Candidate synonyms.
# These require independent verification.

ALIAS_GROUPS = [
    ["Paracetamol", "Acetaminophen"],
    ["Aciclovir", "Acyclovir"],
    ["Amlodipin", "Amlodipine"],
    ["Cefixim", "Cefixime"],
    ["Cefotaxim", "Cefotaxime"],
    ["Cefepim", "Cefepime"],
    ["Cefoperazon", "Cefoperazone"],
    ["Cefpodoxim", "Cefpodoxime"],
    ["Ceftazidim", "Ceftazidime"],
    ["Amoxicilin", "Amoxicillin", "Amoxiciline"],
    ["Acetylcystein", "Acetylcysteine"],
    ["Methylprednisolon", "Methylprednisolone"],
    ["Dexamethason", "Dexamethasone"],
    ["Betamethason", "Betamethasone"],
    ["Loratadin", "Loratadine"],
    ["Desloratadin", "Desloratadine"],
    ["Fexofenadin", "Fexofenadine"],
    ["Rupatadin", "Rupatadine"],
    ["Fenofibrat", "Fenofibrate"],
    ["Sulfamethoxazol", "Sulfamethoxazole"],
    ["Clavulanat", "Clavulanate"],
    ["Acid clavulanic", "Clavulanic acid"],
    ["Acid ascorbic", "Ascorbic acid"],
    ["Acid alendronic", "Alendronic acid"],
    ["Acid thioctic", "Thioctic acid",
     "Alpha lipoic acid"],
    ["Colecalciferol", "Cholecalciferol"],
    ["Metronidazol", "Metronidazole"],
    ["Fluconazol", "Fluconazole"],
    ["Omeprazol", "Omeprazole"],
    ["Esomeprazol", "Esomeprazole"],
    ["Pantoprazol", "Pantoprazole"],
    ["Rabeprazol", "Rabeprazole"],
    ["Lansoprazol", "Lansoprazole"],
    ["Bisoprolol", "Bisoprolol"],
    ["Salbutamol", "Albuterol"]
]

alias_index = defaultdict(set)

for group in ALIAS_GROUPS:

    keys = {norm(name) for name in group}

    for key in keys:
        alias_index[key].update(keys - {key})

# Never strip salts, esters or hydrates automatically.
# They may differ in clinical properties.

print("\n========== MATCH DAV INGREDIENTS ==========")

dav_ingredients = list(
    read_csv(
        OUT / "active_ingredient_candidates.csv"
    )
)

if len(dav_ingredients) != 5680:
    raise RuntimeError(
        "Unexpected DAV ingredient candidate count"
    )

dictionary_keys = sorted(name_index)

mappings = []
mapping_by_code = {}
match_statistics = Counter()

for index, ingredient in enumerate(
    dav_ingredients, start=1
):

    code = ingredient["code"]
    name = ingredient["name"]
    key = norm(name)

    matched_ids = set()
    method = "UNMATCHED"
    score = ""
    suggestions = []

    if key in name_index:

        matched_ids = set(name_index[key])
        method = "EXACT_NAME"
        score = 1.0

    else:

        for alias in alias_index.get(key, set()):
            matched_ids.update(
                name_index.get(alias, set())
            )

        if matched_ids:
            method = "ALIAS_CANDIDATE"

    if len(matched_ids) > 1:
        method = "AMBIGUOUS"

    if len(matched_ids) == 1:

        dd_id = next(iter(matched_ids))

        if dd_drugs[dd_id]["nameConflict"]:
            method = "AMBIGUOUS"

    if not matched_ids and len(key) >= 5:

        # Fuzzy suggestions only, never auto-linked.

        close_names = get_close_matches(
            key,
            dictionary_keys,
            n=3,
            cutoff=0.85
        )

        for close_name in close_names:

            for dd_id in sorted(
                name_index[close_name]
            ):

                suggestions.append({
                    "ddinterId": dd_id,
                    "name": dd_drugs[dd_id]["name"]
                })

        if suggestions:
            method = "FUZZY_CANDIDATE"

    unique_candidate = (
        len(matched_ids) == 1
        and method in {
            "EXACT_NAME",
            "ALIAS_CANDIDATE"
        }
    )

    dd_id = (
        next(iter(matched_ids))
        if unique_candidate else ""
    )

    result = {
        "ingredientCode": code,
        "davName": name,
        "ddinterIdCandidate": dd_id,
        "ddinterNameCandidate": (
            dd_drugs[dd_id]["name"]
            if dd_id else ""
        ),
        "matchMethod": method,
        "nameSimilarity": score,
        "mappingStatus": (
            "UNMAPPED"
            if method == "UNMATCHED"
            else "NEEDS_REVIEW"
        ),
        "isVerified": False,
        "candidateIds": "|".join(
            sorted(matched_ids)
        ),
        "fuzzySuggestions": json.dumps(
            suggestions,
            ensure_ascii=False
        )
    }

    mappings.append(result)
    mapping_by_code[code] = result

    match_statistics[method] += 1

    if index % 500 == 0:
        print(
            f"Matched {index:,}/"
            f"{len(dav_ingredients):,}"
        )

print("\n========== DRUG COVERAGE ==========")

links = list(
    read_csv(
        OUT / "drug_ingredient_candidates.csv"
    )
)

drugs = list(
    read_csv(OUT / "drugs.csv")
)

if len(drugs) != 55030:
    raise RuntimeError("Unexpected DAV drug count")

drug_codes = {
    row["code"] for row in drugs
}

ingredient_links = defaultdict(list)
matched_links = []

for link in links:

    drug_code = link["drugCode"]
    ingredient_code = link["ingredientCode"]

    if drug_code not in drug_codes:
        raise RuntimeError("Orphan drug link")

    if ingredient_code not in mapping_by_code:
        raise RuntimeError("Orphan ingredient link")

    mapping = mapping_by_code[ingredient_code]

    ingredient_links[drug_code].append(mapping)

    matched_links.append({
        **link,
        "ddinterIdCandidate": mapping[
            "ddinterIdCandidate"
        ],
        "ddinterNameCandidate": mapping[
            "ddinterNameCandidate"
        ],
        "matchMethod": mapping["matchMethod"],
        "mappingStatus": "NEEDS_REVIEW",
        "isVerified": False
    })

coverage = Counter()
coverage_rows = []

for drug in drugs:

    code = drug["code"]
    entries = ingredient_links.get(code, [])

    exact = sum(
        row["matchMethod"] == "EXACT_NAME"
        for row in entries
    )

    alias = sum(
        row["matchMethod"] == "ALIAS_CANDIDATE"
        for row in entries
    )

    if not entries:
        status = "NO_INGREDIENT_CANDIDATE"

    elif exact == len(entries):
        status = "ALL_EXTRACTED_NAMES_EXACT"

    elif exact + alias == len(entries):
        status = "ALL_EXTRACTED_NAMES_CANDIDATE"

    elif exact + alias > 0:
        status = "PARTIAL_CANDIDATE"

    else:
        status = "NO_DDINTER_CANDIDATE"

    coverage[status] += 1

    coverage_rows.append({
        "drugCode": code,
        "name": drug["name"],
        "extractedIngredientLinks": len(entries),
        "exactNameLinks": exact,
        "aliasCandidateLinks": alias,
        "coverageStatus": status,
        "compositionVerified": False
    })

print("\n========== EXPORT FILES ==========")

interaction_fields = [
    "ddinterIdA", "ddinterIdB",
    "drugA", "drugB", "level",
    "highestReportedLevel",
    "originalLevels", "levelConflict",
    "evidence", "sourceFiles",
    "sourceLocator", "occurrences",
    "mechanism", "clinicalEffect",
    "recommendation"
]

write_csv(
    OUT / "ddinter_ingredients.csv",
    dd_drugs.values(),
    [
        "ddinterId", "name",
        "nameNormalized", "nameVariants",
        "nameConflict"
    ]
)

write_csv(
    OUT / "ddinter_interactions.csv",
    interactions,
    interaction_fields
)

write_csv(
    REPORTS / "ddinter_level_conflicts.csv",
    conflicts,
    interaction_fields
)

write_csv(
    REPORTS / "ddinter_name_conflicts.csv",
    name_conflicts,
    [
        "ddinterId", "preferredName",
        "nameVariants"
    ]
)

write_csv(
    REPORTS / "ddinter_invalid_records.csv",
    invalid_rows,
    [
        "DDInterID_A", "Drug_A",
        "DDInterID_B", "Drug_B", "Level",
        "sourceFile", "lineNumber", "reason"
    ]
)

write_csv(
    OUT / "dav_ddinter_mapping.csv",
    mappings,
    list(mappings[0].keys())
)

write_csv(
    OUT / "drug_ingredient_matched_candidates.csv",
    matched_links,
    list(matched_links[0].keys())
)

write_csv(
    REPORTS / "dav_ddinter_coverage.csv",
    coverage_rows,
    list(coverage_rows[0].keys())
)

write_csv(
    REPORTS / "unmatched_ingredients.csv",
    [
        row for row in mappings
        if row["matchMethod"] in {
            "UNMATCHED",
            "FUZZY_CANDIDATE",
            "AMBIGUOUS"
        }
    ],
    list(mappings[0].keys())
)

report = {
    "stage": "DDINTER_NORMALIZATION_AND_DAV_MATCHING",
    "createdAt": datetime.now().astimezone().isoformat(),
    "ddinterFiles": len(files),
    "fileStatistics": file_statistics,
    "rawInteractionRecords": stats["rawRecords"],
    "rawInteractionLevels": dict(raw_levels),
    "uniqueDDInterIngredients": len(dd_drugs),
    "uniqueInteractionPairs": len(interactions),
    "duplicatePairRows": stats["duplicatePairRows"],
    "invalidInteractionRecords": len(invalid_rows),
    "levelConflictPairs": len(conflicts),
    "nameConflictIds": len(name_conflicts),
    "normalizedInteractionLevels": dict(unique_levels),
    "davIngredientCandidates": len(dav_ingredients),
    "ingredientMatching": dict(match_statistics),
    "davDrugRecords": len(drugs),
    "davDrugCoverage": dict(coverage),
    "verifiedClinicalMappings": 0,
    "databaseModified": False,
    "readyForClinicalUse": False,
    "elapsedSeconds": round(
        time.time() - START, 2
    )
}

report_file = (
    REPORTS / "ddinter_matching_report.json"
)

with report_file.open(
    "w", encoding="utf-8"
) as f:
    json.dump(
        report, f,
        ensure_ascii=False,
        indent=2
    )

print("\n========================================")
print("DDINTER NORMALIZATION COMPLETED")
print("========================================")

print(
    json.dumps(
        report,
        ensure_ascii=False,
        indent=2
    )
)

print("\nRAW DATA: PRESERVED")
print("NEON DATABASE: UNCHANGED")
print("CLINICAL MAPPINGS: NOT VERIFIED")