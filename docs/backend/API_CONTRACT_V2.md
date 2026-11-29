# SmartPrescription – API Contract V2 (OCR and prescriptions)

Extends V1. Development only. No production access to auth or DRAFT catalogue. All JSON endpoints return `{ok:true,data:...}` or `{ok:false,error:{code,message,fields?}}`. NextAuth session cookie is required; never send a database credential to the browser. All examples use synthetic test data.

| Method | Route | Description |
|---|---|---|
| GET | /api/profiles | Own profile list |
| POST | /api/profiles | Create own profile |
| GET | /api/prescriptions?page=1&limit=20&profileId=...&status=DRAFT | Own history; filters optional |
| POST | /api/prescriptions | Create draft |
| GET | /api/prescriptions/[id] | Own prescription, items, latest OCR |
| PATCH | /api/prescriptions/[id] | Replace full draft item list and optionally edit metadata |
| POST | /api/prescriptions/[id]/ocr?revision=1 | OCR image binary (see below) |
| POST | /api/prescriptions/[id]/confirm | Human confirmation |
| GET | /api/prescriptions/[id]/image | Authenticated JPEG preview |

## Create profile
`POST /api/profiles` JSON `{ "name":"Synthetic profile", "relation":"SELF", "birthDate":null }`. birthDate optional YYYY-MM-DD or null. Profile response includes id/name/relation/birthDate.

## Create prescription
`POST /api/prescriptions` JSON `{ "profileId":"<owned profile ID>", "title":"Synthetic example", "prescriptionDate":"2026-11-29", "hospitalName":null, "doctorName":null }`. Metadata is optional, nullable. Returns 201 and detail; revision 1, status DRAFT.

## OCR
Send a raw File/Blob as request body, not FormData. Content-Type image/jpeg, image/png or image/webp, header `X-Demo-Data: 1`, query `revision=<current revision>`; include `replace=1` only after user explicitly agrees to replace current draft items. Max 8 MiB, 25 million decoded pixels, single-frame image, 180-second worker timeout; request is synchronous. Example:

```ts
const r = await fetch(`/api/prescriptions/${id}/ocr?revision=${revision}`, {
  method: 'POST', headers: {'Content-Type': file.type, 'X-Demo-Data':'1'}, body: file
});
const response = await r.json();
```

Only synthetic or fully de-identified images. Image preprocessing uses Sharp (EXIF auto-orientation, resize within 2400px, remove metadata, grayscale/normalize for recognition). Tesseract.js `vie+eng`, language model assets may need Internet on first run; images processed locally by separate Node process, not sent to an OCR cloud service. Preview is re-encoded JPEG; private local filesystem, not original bytes, not persistent across machines/hosting. No public static image path. `GET .../image` returns JPEG directly (not JSON); other errors JSON.

OCR returns updated detail and increments revision. `ocr`: `{id,status,rawText,extractedFields,confidence,processingMs,errorCode,createdAt}`. `extractedFields`: `{catalogVersion,prescriptionRevision,requiresReview,suggestions:[{lineNumber,raw,matchedPrefix,candidateCount,candidates:[{id,name,registrationNumber,strengthText}],includedAsDraft}]}`. Confidence is the engine's overall score (0–100), not medical accuracy. `ocr` may be null; if an older OCR revision is shown, it is historical. All OCR items are UNMATCHED, no automatic product ID, strength, dose, ingredient mapping or clinical verification. User must choose a product and/or edit raw text; unrecognized lines may need manual entry. Empty OCR result can still require manual entry. Failed OCR returns error, no successful OCR result committed. Original draft retained on failure; ambiguous commit outcome requires re-fetch.

## Edit
`PATCH /api/prescriptions/[id]` with current revision and full item list (max 100; JSON max 256 KiB):

```json
{"revision":2,"title":"Synthetic test","items":[{"drugId":null,"drugName":"Example raw name","drugNameRaw":"Example OCR line","strengthText":null,"dosageForm":null,"route":null,"dosePerIntake":null,"doseUnit":null,"frequencyPerDay":null,"durationDays":null,"quantity":null,"quantityUnit":null,"usageText":null}]}
```

Optional fields can be omitted. All items replaced, IDs may change. Selected drugId must be from the allowed active catalogue; server uses catalogue product name and sets MANUAL; null means UNMATCHED. No client-supplied match status, confidence, confirmation or order. Decimal input can be positive decimal string or number; output decimal fields are strings/null. Do not infer dosage. Metadata omitted = unchanged; null = clear. Editing increments revision and sets DRAFT, clears confirmation; previous analysis remains historical. UI must invalidate old analysis. For concurrent edits, 409 REVISION_CONFLICT -> reload current detail, ask user before replacing. No auto-retry of write requests.

## Confirm
`POST /api/prescriptions/[id]/confirm` JSON `{ "revision":3, "reviewed":true }`. Must have at least one item and be current DRAFT. Sets CONFIRMED and confirmedRevision=current revision, isConfirmed=true on all items. Confirmation means user reviewed transcription, not verified clinical mappings or medical safety. UNMATCHED items are permitted; analysis must report insufficient data. No interaction analysis in V2.

## Detail
Fields: id, profileId, title, prescriptionDate, hospitalName, doctorName, status, revision, confirmedAt, confirmedRevision, createdAt, updatedAt, imageUrl, ocr, items. Items contain fields accepted by PATCH plus id, matchStatus, matchScore, isConfirmed, sortOrder. Dates are ISO strings. List results `{items,pagination:{page,limit,total,totalPages}}`; list rows also have `_count.items`. Profile listing returns array. All ownership checks use session user, not a client-supplied userId. Unauthorized 401, other user's resources 404, bad body 400, invalid image 415/422, 429 busy/rate-limited, 503 unavailable catalogue/auth, 409 stale revision.

## Limitations and integration
- Development-only, synthetic/de-identified data. No deployment to public production yet. No real patient data. No upload of actual prescriptions to git.
- Printed prescriptions only as experimental OCR; no guarantee of line parsing or recognition accuracy. Bounding boxes and confidence per field not implemented. No clinical interpretation. No dosage inference.
- Private JPEGs under `data/private/prescription-images`; local filesystem not encrypted by application. OCR cache `data/ocr-cache`. Both under git-ignored data/. Logs must not contain medical data. Real deployment requires encrypted protected storage, retention/deletion, consent and access auditing.
- No delete prescription/profile, password recovery, profile editing, PDF recognition, job queue or multi-server OCR yet. Analysis will be delivered separately. No clinical mapping promotion or publication.
