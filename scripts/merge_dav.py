import csv
import json
import time
from pathlib import Path
from datetime import datetime

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw" / "dav"
PAGES = RAW / "pages"
REPORTS = ROOT / "data" / "reports"
CHECKPOINT = ROOT / "data" / "checkpoints" / "dav_checkpoint.json"

JSON_FILE = RAW / "dav_full.json"
CSV_FILE = RAW / "dav_full.csv"
REPORT_FILE = REPORTS / "dav_download_report.json"

started = time.time()

REPORTS.mkdir(parents=True, exist_ok=True)

def read_json(path):
    with path.open("r", encoding="utf-8-sig") as f:
        return json.load(f)

def flatten_records(value):
    if isinstance(value, list):
        for item in value:
            yield from flatten_records(item)
    elif isinstance(value, dict):
        if "id" not in value and "tenThuoc" not in value:
            raise ValueError("Unexpected record structure")
        yield value
    else:
        raise ValueError(
            f"Unexpected JSON type: {type(value).__name__}"
        )

def nested(record, key):
    value = record.get(key)
    return value if isinstance(value, dict) else {}

def cell(value):
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False)
    return value

def missing(value):
    return value is None or str(value).strip() == ""

if not CHECKPOINT.exists():
    raise RuntimeError("Checkpoint file not found")

checkpoint = read_json(CHECKPOINT)
expected_total = int(checkpoint["totalCount"])

if not checkpoint.get("completed"):
    raise RuntimeError("Download checkpoint is not completed")

files = sorted(
    PAGES.glob("page_*.json"),
    key=lambda p: int(p.stem.split("_")[-1])
)

if not files:
    raise RuntimeError("No downloaded page files found")

print("\n========== PRE-CHECK ==========")
print("Expected records:", expected_total)
print("Page files:", len(files))
print("Source:", PAGES)

fields = [
    "externalId",
    "name",
    "registrationNumber",
    "previousRegistrationNumber",
    "ingredientTextRaw",
    "strengthText",
    "dosageForm",
    "route",
    "packaging",
    "qualityStandard",
    "shelfLife",
    "drugType",
    "drugGroup",
    "manufacturer",
    "manufacturerAddress",
    "country",
    "registrationCompany",
    "registrationCompanyAddress",
    "registrationDate",
    "registrationRenewalDate",
    "registrationExpiryDate",
    "registrationDecision",
    "registrationDecisionUrl",
    "registrationBatch",
    "isExpired",
    "isWithdrawn",
    "sourceIsActive",
    "packageInsert",
    "productLabel",
    "labelAndInsert"
]

seen_ids = set()
duplicates = []
raw_count = 0
exported_count = 0
missing_id = 0

quality = {
    "missingName": 0,
    "missingIngredient": 0,
    "missingStrength": 0,
    "missingDosageForm": 0,
    "missingRoute": 0,
    "missingRegistrationNumber": 0
}

json_tmp = JSON_FILE.with_suffix(".json.tmp")
csv_tmp = CSV_FILE.with_suffix(".csv.tmp")

print("\n========== MERGE AND EXPORT ==========")

with json_tmp.open("w", encoding="utf-8") as jf, \
     csv_tmp.open("w", encoding="utf-8-sig", newline="") as cf:

    writer = csv.DictWriter(cf, fieldnames=fields)
    writer.writeheader()

    jf.write("[\n")

    first = True

    for page_number, path in enumerate(files, start=1):

        page_offset = int(path.stem.split("_")[-1])

        if page_offset != raw_count:
            raise RuntimeError(
                f"Page offset mismatch: "
                f"expected {raw_count}, found {page_offset}"
            )

        records = list(flatten_records(read_json(path)))

        if not records:
            raise RuntimeError(f"Empty page: {path.name}")

        for r in records:

            raw_count += 1

            record_id = r.get("id")

            if missing(record_id):
                missing_id += 1
            else:
                key = str(record_id)

                if key in seen_ids:
                    duplicates.append({
                        "externalId": key,
                        "name": r.get("tenThuoc"),
                        "page": path.name
                    })
                    continue

                seen_ids.add(key)

            b = nested(r, "thongTinThuocCoBan")
            m = nested(r, "congTySanXuat")
            reg = nested(r, "thongTinDangKyThuoc")
            company = nested(r, "congTyDangKy")
            doc = nested(r, "thongTinTaiLieu")

            row = {
                "externalId": record_id,
                "name": r.get("tenThuoc"),
                "registrationNumber": r.get("soDangKy"),
                "previousRegistrationNumber": r.get("soDangKyCu"),
                "ingredientTextRaw": b.get("hoatChatChinh"),
                "strengthText": b.get("hamLuong"),
                "dosageForm": b.get("dangBaoChe"),
                "route": b.get("tenDuongDung"),
                "packaging": b.get("dongGoi"),
                "qualityStandard": b.get("tieuChuan"),
                "shelfLife": b.get("tuoiTho"),
                "drugType": b.get("loaiThuoc"),
                "drugGroup": b.get("nhomThuoc"),
                "manufacturer": m.get("tenCongTySanXuat"),
                "manufacturerAddress": m.get("diaChiSanXuat"),
                "country": m.get("nuocSanXuat"),
                "registrationCompany": company.get("tenCongTyDangKy"),
                "registrationCompanyAddress": company.get("diaChiDangKy"),
                "registrationDate": reg.get("ngayCapSoDangKy"),
                "registrationRenewalDate": reg.get("ngayGiaHanSoDangKy"),
                "registrationExpiryDate": reg.get("ngayHetHanSoDangKy"),
                "registrationDecision": reg.get("soQuyetDinh"),
                "registrationDecisionUrl": reg.get("urlSoQuyetDinh"),
                "registrationBatch": reg.get("dotCap"),
                "isExpired": r.get("isHetHan"),
                "isWithdrawn": r.get("isDaRutSoDangKy"),
                "sourceIsActive": r.get("isActive"),
                "packageInsert": doc.get("urlHuongDanSuDung"),
                "productLabel": doc.get("urlNhan"),
                "labelAndInsert": doc.get("urlNhanVaHDSD")
            }

            checks = {
                "missingName": "name",
                "missingIngredient": "ingredientTextRaw",
                "missingStrength": "strengthText",
                "missingDosageForm": "dosageForm",
                "missingRoute": "route",
                "missingRegistrationNumber": "registrationNumber"
            }

            for metric, field in checks.items():
                if missing(row[field]):
                    quality[metric] += 1

            writer.writerow({
                key: cell(value)
                for key, value in row.items()
            })

            if not first:
                jf.write(",\n")

            json.dump(r, jf, ensure_ascii=False)
            first = False

            exported_count += 1

        if page_number % 25 == 0 or page_number == len(files):
            percent = raw_count / expected_total * 100
            print(
                f"Page {page_number}/{len(files)} | "
                f"{raw_count}/{expected_total} | "
                f"{percent:.2f}%"
            )

    jf.write("\n]\n")

if raw_count != expected_total:
    raise RuntimeError(
        f"Record count mismatch: "
        f"{raw_count} != {expected_total}"
    )

if raw_count != exported_count + len(duplicates):
    raise RuntimeError("Export count verification failed")

json_tmp.replace(JSON_FILE)
csv_tmp.replace(CSV_FILE)

duplicate_file = REPORTS / "dav_duplicate_ids.csv"

with duplicate_file.open(
    "w", encoding="utf-8-sig", newline=""
) as f:
    writer = csv.DictWriter(
        f, fieldnames=["externalId", "name", "page"]
    )
    writer.writeheader()
    writer.writerows(duplicates)

report = {
    "source": "Cuc Quan ly Duoc - DAV",
    "mergedAt": datetime.now().astimezone().isoformat(),
    "reportedTotal": expected_total,
    "downloadedRecords": raw_count,
    "exportedRecords": exported_count,
    "duplicateIds": len(duplicates),
    "missingId": missing_id,
    **quality,
    "pages": len(files),
    "jsonFile": str(JSON_FILE),
    "csvFile": str(CSV_FILE),
    "jsonSizeMB": round(JSON_FILE.stat().st_size / 1024**2, 2),
    "csvSizeMB": round(CSV_FILE.stat().st_size / 1024**2, 2),
    "mergeSeconds": round(time.time() - started, 2),
    "requiresReview": bool(
        duplicates
        or missing_id
        or quality["missingName"]
        or quality["missingIngredient"]
        or quality["missingRegistrationNumber"]
    )
}

with REPORT_FILE.open("w", encoding="utf-8") as f:
    json.dump(report, f, ensure_ascii=False, indent=2)

print("\n========================================")
print("DAV MERGE COMPLETED")
print("========================================")
print(json.dumps(report, ensure_ascii=False, indent=2))

print("\nOriginal page files: PRESERVED")
print("Neon database: UNCHANGED")
print("READY FOR DATA NORMALIZATION REVIEW")