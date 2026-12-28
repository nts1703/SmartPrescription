# V3 ROUND 1 — Compatibility checkpoint (DRAFT, B review required)

Baseline 1b2d576; Backend PR #1 e745ce2, develop aa456b9 as of 12 Dec 2026. Verify live Git before merge. This document does not approve new API fields or DB changes. A and C retain the 12 Dec round-1 prompts and existing ownership; only B edits this contract and shared configuration.

## Existing behavior to preserve
- API envelope `{ok:true,data}` / `{ok:false,error:{code,message,fields?}}`, NextAuth separately; no endpoint/DTO change in this patch. HTTP 429 RATE_LIMIT retains status/code; message may contain approximate wait seconds (not a Retry-After header). C reads server code/message; no hardcoded timer. HTTP 503 reset delivery codes retained. No production auth change.
- Profile: name, optional relation and birthDate; canonical SELF/PARENT/CHILD/SPOUSE/SIBLING/OTHER or null, existing aliases; NFC names and aliases; YYYY-MM-DD calendar date 1900-01-01 through today in VN. No new health fields.
- Manual catalog search: `/api/drugs` existing pagination/catalog envelope; exact search first, existing fuzzy fallback only if no exact results. No auto selection, no substitute drugs. A owns OCR matching; B owns catalog.ts. A proposes pure shared matching API later. C shows manual choices; not limited to OCR top 3.
- OCR suggestions: max 3 compatible/unknown-strength eligible candidates, dedup by product ID, requires manual review. A owns runtime, C owns presentation. Never infer verified ingredient/identity from observed text or score.
- PATCH/confirm: existing strict schema, revision and manual selection semantics unchanged. Selected product ID must belong to active current catalog; new revision invalidates old confirmation; do not reuse stale suggestions. Unknown stays null. No new fields in PATCH.
- Analysis: distinguish candidatePairs / highestCandidateLevel from evaluatedPairs / highestLevel. Existing demo policy remains UNKNOWN even when candidate evidence exists. No clinical verification is fabricated. FR-11 dosage is Should; missing evidence stays unknown.

## Pending coordination (not implemented or approved)
- A proposes continuationLines, continuationRequiresReview, reviewText as optional OCR evidence; they exist on unmerged OCR snapshot. B approves exact types and C handles missing fields.
- observedIngredients, rowRef, fieldEvidence: tentative names only; no new schema or write DTO in this patch. Decide provenance, row identity across revisions, optional fields and examples before implementing. C must not bind ambiguous raw-text matches or compute clinical data.
- B investigates save/confirm failure on sanitized real-test fixture; trace API request/response, revision, saved drugId, then links/mappings. No conclusion yet that persistence is defective.
- B owns BUG-14 health fields, BUG-15/18 data audit, BUG-16 analysis, BUG-17 rules, reset real email/production auth. No migration or catalog write in this patch.
- A delivers OCR PR after fixing V549; B registers approved new OCR tests in package.json after delivery, preserving profile/catalog tests. C uses existing APIs or clearly labeled fixtures pending integration. Both send requests for B-owned files; no cross-branch copy or direct push develop/main.

## Approval gate
B shares this draft with A/C, confirms exact source and DTOs, records approved changes in the final V3_INTEGRATION_CONTRACT.md. New fields must be additive and nullable/optional where needed. Review each PR on exact SHA, test separate DB, merge sequentially, run full E2E. No direct push/force push, no DB secrets or real patient data in Git.
