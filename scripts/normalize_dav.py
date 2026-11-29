import csv
import re
import json
import unicodedata
import hashlib
import time

from pathlib import Path
from collections import Counter
from datetime import datetime
from decimal import Decimal, InvalidOperation

ROOT = Path(__file__).resolve().parent.parent

SOURCE = ROOT / "data/raw/dav/dav_full.csv"
OUT = ROOT / "data/processed"
REPORTS = ROOT / "data/reports"

OUT.mkdir(parents=True, exist_ok=True)
REPORTS.mkdir(parents=True, exist_ok=True)

START = time.time()

if not SOURCE.exists():
    raise FileNotFoundError(SOURCE)

csv.field_size_limit(10_000_000)

NULL_VALUES = {
    "", "-", "--", "---", "null", "none",
    "n/a", "nan", "khong co", "không có"
}

def clean(value):
    if value is None:
        return ""

    value = unicodedata.normalize("NFC", str(value))
    value = re.sub(r"[\u200b\u200c\u200d\ufeff]", "", value)
    value = re.sub(r"\s+", " ", value).strip()

    if value.casefold() in NULL_VALUES:
        return ""

    return value

def normalize(value):
    return clean(value).casefold()

def search_key(value):
    value = normalize(value)
    value = value.replace("đ", "d")

    value = unicodedata.normalize("NFD", value)

    value = "".join(
        c for c in value
        if unicodedata.category(c) != "Mn"
    )

    return value

def stable_code(prefix, value):
    digest = hashlib.sha256(
        value.encode("utf-8")
    ).hexdigest()[:24]

    return f"{prefix}-{digest}"

def parse_bool(value):
    value = normalize(value)

    if value in {"true", "1"}:
        return True

    if value in {"false", "0"}:
        return False

    return None

def parse_date(value):
    value = clean(value)

    if not value:
        return ""

    try:
        return datetime.fromisoformat(
            value.replace("Z", "+00:00")
        ).date().isoformat()
    except ValueError:
        pass

    for fmt in (
        "%d/%m/%Y",
        "%d-%m-%Y",
        "%Y-%m-%d",
        "%d/%m/%Y %H:%M:%S"
    ):
        try:
            return datetime.strptime(
                value, fmt
            ).date().isoformat()
        except ValueError:
            continue

    return ""

def split_top_level(text):
    # Split only outside brackets.
    # Do not split decimal commas.
    parts = []
    buffer = []
    stack = []

    pairs = {
        ")": "(",
        "]": "[",
        "}": "{"
    }

    for i, char in enumerate(text):

        if char in "([{":
            stack.append(char)

        elif char in ")]}":
            if not stack or stack[-1] != pairs[char]:
                return [text], False

            stack.pop()

        decimal_comma = (
            char == ","
            and i > 0
            and i + 1 < len(text)
            and text[i - 1].isdigit()
            and text[i + 1].isdigit()
        )

        if (
            not stack
            and char in ";,+"
            and not decimal_comma
        ):
            part = clean("".join(buffer))

            if part:
                parts.append(part)

            buffer = []
        else:
            buffer.append(char)

    if stack:
        return [text], False

    part = clean("".join(buffer))

    if part:
        parts.append(part)

    return parts, True

NUMBER = r"(?:\d{1,3}(?:\.\d{3}){2,}|\d+(?:[.,]\d+)?)"

UNIT = (
    r"(?:mcg|ug|µg|μg|mg|kg|g|"
    r"mmol|mEq|IU|UI|ml|mL|l|L|%)"
)

STRENGTH_PATTERN = re.compile(
    rf"(?<![\w.,])"
    rf"(?P<value>{NUMBER})\s*"
    rf"(?P<unit>{UNIT})"
    rf"(?:\s*/\s*"
    rf"(?P<denominator>{NUMBER})?\s*"
    rf"(?P<denominatorUnit>ml|mL|l|L|g|mg))?"
    rf"(?![\w/])",
    re.IGNORECASE
)

def parse_number(value):
    if not value:
        return ""

    if re.fullmatch(
        r"\d{1,3}(?:\.\d{3}){2,}", value
    ):
        value = value.replace(".", "")

    # Ambiguous single thousand separator:
    # do not silently interpret.
    elif re.fullmatch(r"\d{1,3}\.\d{3}", value):
        return ""

    value = value.replace(",", ".")

    try:
        return format(Decimal(value), "f")
    except InvalidOperation:
        return ""

def canonical_unit(value):
    value = value.casefold()

    return {
        "ug": "mcg",
        "µg": "mcg",
        "μg": "mcg",
        "ui": "IU",
        "iu": "IU",
        "meq": "mEq",
        "ml": "mL",
        "l": "L"
    }.get(value, value)

def extract_strengths(text):
    results = []

    for match in STRENGTH_PATTERN.finditer(text):

        value = parse_number(match.group("value"))
        denominator = match.group("denominator")
        denominator_unit = match.group("denominatorUnit")

        results.append({
            "raw": match.group(0),
            "value": value,
            "unit": canonical_unit(match.group("unit")),
            "denominatorValue": (
                parse_number(denominator or "1")
                if denominator_unit else ""
            ),
            "denominatorUnit": (
                canonical_unit(denominator_unit)
                if denominator_unit else ""
            )
        })

    return results

DOSAGE_FORMS = {
    "vien nen bao phim": "Viên nén bao phim",
    "vien nen": "Viên nén",
    "vien nang cung": "Viên nang cứng",
    "vien nang mem": "Viên nang mềm",
    "vien nang": "Viên nang",
    "dung dich tiem": "Dung dịch tiêm",
    "dung dich tiem truyen": "Dung dịch tiêm truyền",
    "bot pha tiem": "Bột pha tiêm",
    "thuoc bot pha tiem": "Bột pha tiêm",
    "bot dong kho pha tiem": "Bột đông khô pha tiêm",
    "dung dich uong": "Dung dịch uống",
    "hon dich uong": "Hỗn dịch uống",
    "bot pha hon dich uong": "Bột pha hỗn dịch uống",
    "thuoc bot pha hon dich uong": "Bột pha hỗn dịch uống",
    "dung dich nho mat": "Dung dịch nhỏ mắt",
    "kem boi da": "Kem bôi da",
    "siro": "Siro",
    "syrup": "Siro",
    "vien nen sui bot": "Viên nén sủi bọt",
    "vien nen nhai": "Viên nén nhai",
    "vien nen bao duong": "Viên nén bao đường",
    "vien nen bao tan trong ruot": "Viên nén bao tan trong ruột",
    "vien nen phan tan": "Viên nén phân tán",
    "vien nen phan tan trong mieng": "Viên nén phân tán trong miệng",
    "vien nen khong bao": "Viên nén không bao",
    "thuoc bot uong": "Thuốc bột uống",
    "thuoc com": "Thuốc cốm",
    "cao long": "Cao lỏng",
    "nguyen lieu lam thuoc": "Nguyên liệu làm thuốc"
}

def normalize_dosage_form(value):
    return DOSAGE_FORMS.get(
        search_key(value),
        clean(value)
    )

# Candidate aliases only.
# These are not automatically verified clinical mappings.

ALIAS_CANDIDATES = {
    "acetaminophen": "Paracetamol",
    "paracetamol": "Paracetamol",
    "aciclovir": "Aciclovir",
    "acyclovir": "Aciclovir",
    "amlodipin": "Amlodipine",
    "amlodipine": "Amlodipine",
    "cefixim": "Cefixime",
    "cefixime": "Cefixime",
    "cefotaxim": "Cefotaxime",
    "cefotaxime": "Cefotaxime",
    "amoxicilin": "Amoxicillin",
    "amoxicillin": "Amoxicillin",
    "amoxiciline": "Amoxicillin",
    "methylprednisolon": "Methylprednisolone",
    "methylprednisolone": "Methylprednisolone",
    "acetylcystein": "Acetylcysteine",
    "acetylcysteine": "Acetylcysteine",
    "sulfamethoxazol": "Sulfamethoxazole",
    "sulfamethoxazole": "Sulfamethoxazole",
    "dexamethason": "Dexamethasone",
    "dexamethasone": "Dexamethasone",
    "betamethason": "Betamethasone",
    "betamethasone": "Betamethasone",
    "fenofibrat": "Fenofibrate",
    "fenofibrate": "Fenofibrate",
    "desloratadin": "Desloratadine",
    "desloratadine": "Desloratadine",
    "loratadin": "Loratadine",
    "loratadine": "Loratadine"
}

COMPLEX_MARKERS = (
    "tuong duong",
    "tuong ung",
    "hon hop",
    "duoc lieu",
    "chiet xuat",
    "extractum",
    "cao kho",
    "cao dac",
    "cao long",
    "tinh dau",
    "phan doan",
    "micronized",
    "pellets",
    "moi vien",
    "moi goi",
    "moi ml",
    "moi 100 ml",
    "chua:",
    "ty le"
)

SALT_MARKERS = re.compile(
    r"\b(?:hydrochloride|hydroclorid|hcl|"
    r"hydrobromide|hydrat|hydrate|"
    r"monohydrat|monohydrate|"
    r"trihydrat|trihydrate|"
    r"pentahydrat|pentahydrate|"
    r"sulfat|sulfate|"
    r"phosphat|phosphate|"
    r"natri|sodium|potassium|kali|"
    r"citrat|citrate|"
    r"besylat|besylate|"
    r"fumarat|fumarate|"
    r"proxetil|propionat|propionate|"
    r"dipropionat|dipropionate)\b",
    re.IGNORECASE
)

def ingredient_candidate(part):
    raw = clean(part)

    flags = []

    # Explicit "under the form of" statement.
    form_match = re.fullmatch(
        r"(.+?)\s*\(\s*dưới dạng\s+([^()]+)\)"
        r"\s*(.*)",
        raw,
        flags=re.IGNORECASE
    )

    substance_form = ""
    name_source = raw

    if form_match:
        name_source = clean(form_match.group(1))
        substance_form = clean(form_match.group(2))
        flags.append("EXPLICIT_SUBSTANCE_FORM")

        outside_strength = clean(form_match.group(3))

        if outside_strength:
            name_source += " " + outside_strength

    elif "(" in raw or ")" in raw:
        flags.append("COMPLEX_PARENTHESES")

    strengths = extract_strengths(name_source)

    # Remove strength only when it is a single
    # unambiguous trailing expression.
    name = name_source

    if len(strengths) == 1:

        matches = list(
            STRENGTH_PATTERN.finditer(name_source)
        )

        match = matches[0]

        if match.end() == len(name_source):
            name = clean(name_source[:match.start()])

    elif len(strengths) > 1:
        flags.append("MULTIPLE_STRENGTHS")

    if SALT_MARKERS.search(search_key(name)):
        flags.append("SALT_OR_DERIVATIVE")

    if any(
        marker in search_key(raw)
        for marker in COMPLEX_MARKERS
    ):
        flags.append("COMPLEX_COMPOSITION")

    if not name or not any(c.isalpha() for c in name):
        flags.append("INVALID_NAME")

    if re.search(r"\d", name):
        flags.append("NUMBER_IN_NAME")

    canonical = ALIAS_CANDIDATES.get(
        normalize(name), name
    )

    if normalize(canonical) != normalize(name):
        flags.append("ALIAS_CANDIDATE")

    return {
        "ingredientNameRaw": raw,
        "candidateName": canonical,
        "candidateNormalized": normalize(canonical),
        "substanceForm": substance_form,
        "strengthCandidates": strengths,
        "flags": flags
    }

def parse_document_field(value):
    value = clean(value)

    if not value:
        return [], False

    try:
        result = json.loads(value)
    except (ValueError, TypeError):
        return [], True

    if isinstance(result, dict):
        result = [result]

    if not isinstance(result, list):
        return [], True

    documents = [
        item for item in result
        if isinstance(item, dict)
    ]

    return documents, len(documents) != len(result)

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

drugs = []
ingredients = {}
links = []
aliases = {}
documents = []
reviews = []
missing_rows = []

stats = Counter()
forms = Counter()
ingredient_frequency = Counter()
review_reasons = Counter()

seen_ids = set()
seen_documents = set()

print("\n========== NORMALIZE DAV ==========")
print("Input:", SOURCE)

with SOURCE.open(
    "r", encoding="utf-8-sig", newline=""
) as f:

    reader = csv.DictReader(f)

    required = {
        "externalId",
        "name",
        "ingredientTextRaw",
        "strengthText",
        "dosageForm",
        "registrationNumber"
    }

    if not required.issubset(reader.fieldnames or []):
        raise RuntimeError("Missing required CSV columns")

    for index, source in enumerate(reader, start=1):

        stats["inputRecords"] += 1

        row = {
            key: clean(value)
            for key, value in source.items()
        }

        external_id = row["externalId"]

        if not external_id:
            stats["missingId"] += 1
            continue

        if external_id in seen_ids:
            stats["duplicateIds"] += 1
            continue

        seen_ids.add(external_id)

        drug_code = f"DAV-{external_id}"

        name = row["name"]
        ingredient_raw = row["ingredientTextRaw"]
        strength_raw = row["strengthText"]

        reasons = set()

        expired = parse_bool(row.get("isExpired"))
        withdrawn = parse_bool(row.get("isWithdrawn"))

        if withdrawn is True:
            registration_status = "WITHDRAWN"
        elif expired is True:
            registration_status = "EXPIRED"
        elif withdrawn is None:
            registration_status = "WITHDRAWAL_UNKNOWN"
        elif expired is None:
            registration_status = "EXPIRY_UNKNOWN"
        else:
            registration_status = "NO_ADVERSE_FLAG"

        stats[
            f"registration_{registration_status}"
        ] += 1

        dosage_form = normalize_dosage_form(
            row.get("dosageForm")
        )

        forms[dosage_form or "MISSING"] += 1

        registration_date = parse_date(
            row.get("registrationDate")
        )

        expiry_date = parse_date(
            row.get("registrationExpiryDate")
        )

        if (
            row.get("registrationDate")
            and not registration_date
        ):
            reasons.add("INVALID_REGISTRATION_DATE")

        if (
            row.get("registrationExpiryDate")
            and not expiry_date
        ):
            reasons.add("INVALID_EXPIRY_DATE")

        strength_candidates = extract_strengths(
            strength_raw or ingredient_raw
        )

        if not strength_raw and strength_candidates:
            stats["embeddedStrengthCandidates"] += 1

        for candidate in strength_candidates:
            if not candidate["value"]:
                reasons.add("AMBIGUOUS_NUMERIC_FORMAT")

        # Preserve raw composition and avoid guessing
        # active ingredients in complex formulations.

        candidates = []

        if not ingredient_raw:
            reasons.add("MISSING_INGREDIENT")

        elif any(
            marker in search_key(ingredient_raw)
            for marker in COMPLEX_MARKERS
        ):
            reasons.add("COMPLEX_COMPOSITION")

        else:
            parts, balanced = split_top_level(
                ingredient_raw
            )

            if not balanced:
                reasons.add("UNBALANCED_BRACKETS")
            else:
                candidates = [
                    ingredient_candidate(part)
                    for part in parts
                ]

                if len(parts) > 1:
                    reasons.add("MULTIPLE_INGREDIENTS")

        local_ingredient_codes = set()

        for candidate in candidates:

            candidate_name = candidate["candidateName"]

            if not candidate_name:
                reasons.add("INVALID_INGREDIENT_NAME")
                continue

            reasons.update(candidate["flags"])

            if any(
                flag in candidate["flags"]
                for flag in (
                    "INVALID_NAME",
                    "NUMBER_IN_NAME",
                    "COMPLEX_COMPOSITION",
                    "COMPLEX_PARENTHESES"
                )
            ):
                continue

            key = candidate["candidateNormalized"]

            ingredient_code = stable_code("ING", key)

            if ingredient_code not in ingredients:

                ingredients[ingredient_code] = {
                    "code": ingredient_code,
                    "name": candidate_name,
                    "nameNormalized": key,
                    "searchKey": search_key(candidate_name),
                    "reviewStatus": "UNREVIEWED"
                }

            ingredient_frequency[ingredient_code] += 1

            if ingredient_code in local_ingredient_codes:
                reasons.add("DUPLICATE_INGREDIENT_CANDIDATE")

            local_ingredient_codes.add(ingredient_code)

            strengths = candidate["strengthCandidates"]

            if (
                len(candidates) == 1
                and not strengths
                and not candidate["substanceForm"]
                and len(strength_candidates) == 1
            ):
                strengths = strength_candidates

            # No automatic verified dosage or strength.
            # Extracted values are staging candidates.

            links.append({
                "drugCode": drug_code,
                "ingredientCode": ingredient_code,
                "ingredientNameRaw": (
                    candidate["ingredientNameRaw"]
                ),
                "substanceForm": candidate["substanceForm"],
                "strengthCandidates": json.dumps(
                    strengths, ensure_ascii=False
                ),
                "mappingStatus": "NEEDS_REVIEW",
                "flags": "|".join(candidate["flags"])
            })

            alias = candidate["ingredientNameRaw"]

            alias_key = (
                ingredient_code,
                normalize(alias)
            )

            aliases[alias_key] = {
                "ingredientCode": ingredient_code,
                "alias": alias,
                "aliasNormalized": normalize(alias),
                "aliasType": "DAV_RAW_CANDIDATE",
                "isVerified": False
            }

        if not local_ingredient_codes:
            mapping_status = "UNMAPPED"
        else:
            mapping_status = "NEEDS_REVIEW"

        for field, value in {
            "name": name,
            "registrationNumber": row["registrationNumber"],
            "ingredientTextRaw": ingredient_raw,
            "strengthText": strength_raw,
            "dosageForm": dosage_form,
            "route": row.get("route")
        }.items():

            if not value:
                stats[f"missing_{field}"] += 1

                missing_rows.append({
                    "drugCode": drug_code,
                    "name": name,
                    "field": field
                })

        drug = {
            "code": drug_code,
            "externalId": external_id,
            "name": name,
            "nameNormalized": normalize(name),
            "searchKey": search_key(name),
            "registrationNumber": row["registrationNumber"],
            "previousRegistrationNumber": row.get(
                "previousRegistrationNumber"
            ),
            "ingredientTextRaw": ingredient_raw,
            "strengthText": strength_raw,
            "strengthCandidates": json.dumps(
                strength_candidates,
                ensure_ascii=False
            ),
            "dosageForm": dosage_form,
            "dosageFormRaw": row.get("dosageForm"),
            "route": row.get("route"),
            "manufacturer": row.get("manufacturer"),
            "manufacturerAddress": row.get(
                "manufacturerAddress"
            ),
            "country": row.get("country"),
            "registrationCompany": row.get(
                "registrationCompany"
            ),
            "registrationDate": registration_date,
            "registrationExpiryDate": expiry_date,
            "registrationDecision": row.get(
                "registrationDecision"
            ),
            "packaging": row.get("packaging"),
            "qualityStandard": row.get("qualityStandard"),
            "shelfLife": row.get("shelfLife"),
            "isExpired": expired,
            "isWithdrawn": withdrawn,
            "sourceIsActive": parse_bool(
                row.get("sourceIsActive")
            ),
            "registrationStatus": registration_status,
            "ingredientMappingStatus": mapping_status
        }

        drugs.append(drug)

        stats[f"mapping_{mapping_status}"] += 1

        if reasons:

            for reason in reasons:
                review_reasons[reason] += 1

            reviews.append({
                "drugCode": drug_code,
                "name": name,
                "ingredientTextRaw": ingredient_raw,
                "strengthText": strength_raw,
                "reasons": "|".join(sorted(reasons))
            })

        for field, document_type in (
            ("packageInsert", "PACKAGE_INSERT"),
            ("productLabel", "PRODUCT_LABEL"),
            ("labelAndInsert", "OTHER")
        ):

            items, invalid = parse_document_field(
                row.get(field)
            )

            if invalid:
                stats["invalidDocumentFields"] += 1

            for item in items:

                locator = clean(item.get("duongDanTep"))

                if not locator:
                    continue

                key = (
                    drug_code,
                    document_type,
                    locator
                )

                if key in seen_documents:
                    continue

                seen_documents.add(key)

                documents.append({
                    "drugCode": drug_code,
                    "documentType": document_type,
                    "title": clean(item.get("moTaTep")),
                    "sourceLocator": locator,
                    "url": (
                        locator
                        if locator.startswith(
                            ("https://", "http://")
                        )
                        else ""
                    ),
                    "rawData": json.dumps(
                        item, ensure_ascii=False
                    )
                })

        if index % 5000 == 0:
            print(f"Processed: {index:,}")

print("\n========== VERIFY COUNTS ==========")

if stats["inputRecords"] != (
    len(drugs)
    + stats["duplicateIds"]
    + stats["missingId"]
):
    raise RuntimeError("Record count mismatch")

if stats["inputRecords"] != 55030:
    raise RuntimeError(
        "Unexpected source record count"
    )

print("Input records:", stats["inputRecords"])
print("Output drugs:", len(drugs))

print("\n========== EXPORT ==========")

write_csv(
    OUT / "drugs.csv",
    drugs,
    list(drugs[0].keys())
)

write_csv(
    OUT / "active_ingredient_candidates.csv",
    ingredients.values(),
    [
        "code", "name", "nameNormalized",
        "searchKey", "reviewStatus"
    ]
)

write_csv(
    OUT / "drug_ingredient_candidates.csv",
    links,
    [
        "drugCode", "ingredientCode",
        "ingredientNameRaw", "substanceForm",
        "strengthCandidates", "mappingStatus",
        "flags"
    ]
)

write_csv(
    OUT / "active_ingredient_alias_candidates.csv",
    aliases.values(),
    [
        "ingredientCode", "alias",
        "aliasNormalized", "aliasType",
        "isVerified"
    ]
)

write_csv(
    OUT / "drug_documents.csv",
    documents,
    [
        "drugCode", "documentType",
        "title", "sourceLocator",
        "url", "rawData"
    ]
)

write_csv(
    REPORTS / "needs_review.csv",
    reviews,
    [
        "drugCode", "name",
        "ingredientTextRaw", "strengthText",
        "reasons"
    ]
)

write_csv(
    REPORTS / "missing_fields.csv",
    missing_rows,
    ["drugCode", "name", "field"]
)

write_csv(
    REPORTS / "dosage_form_statistics.csv",
    [
        {"dosageForm": name, "count": count}
        for name, count in forms.most_common()
    ],
    ["dosageForm", "count"]
)

write_csv(
    REPORTS / "ingredient_frequency.csv",
    [
        {
            "ingredientCode": code,
            "name": ingredients[code]["name"],
            "count": count
        }
        for code, count
        in ingredient_frequency.most_common()
    ],
    ["ingredientCode", "name", "count"]
)

report = {
    "stage": "DAV_NORMALIZATION_STAGE_1",
    "createdAt": datetime.now().astimezone().isoformat(),
    "inputRecords": stats["inputRecords"],
    "normalizedDrugs": len(drugs),
    "ingredientCandidates": len(ingredients),
    "drugIngredientCandidates": len(links),
    "aliasCandidates": len(aliases),
    "documentRecords": len(documents),
    "recordsWithReviewFlags": len(reviews),
    "verifiedClinicalMappings": 0,
    "statistics": dict(stats),
    "reviewReasons": dict(review_reasons),
    "elapsedSeconds": round(time.time() - START, 2),
    "databaseModified": False,
    "readyForClinicalUse": False
}

report_file = REPORTS / "normalization_report.json"

with report_file.open("w", encoding="utf-8") as f:
    json.dump(
        report, f,
        ensure_ascii=False,
        indent=2
    )

print("\n========================================")
print("DAV NORMALIZATION STAGE 1 COMPLETED")
print("========================================")
print(json.dumps(report, ensure_ascii=False, indent=2))

print("\nRAW DATA: PRESERVED")
print("NEON DATABASE: UNCHANGED")
print("READY FOR INGREDIENT MATCHING")