# INTEGRATION REQUESTS - ROUND 1

Status: Pending owner approval
Owner: Member A - OCR/Matching
Source checkpoint: V5.4.9

## IR-01 - OCR Test Integration
Owner: B
File: package.json
Request: Integrate OCR line parser tests into the backend test suite.

## IR-02 - TypeScript Backup Exclusion
Owner: B
File: tsconfig.json
Request: Prevent local backup files from entering TypeScript compilation.

## IR-03 - Rate Limit Handling
Owner: B
File: src/lib/backend/password.ts
Request: Review retry timing and HTTP 429 handling.

## IR-04 - OCR Continuation Evidence
Owner: C
File: PrescriptionReviewView.tsx
Request: Display multiline OCR evidence and manual review warnings.

## IR-05 - HTTP 422 Handling
Owner: C
File: src/services/api-client.ts
Request: Display OCR image quality validation errors.

## IR-06 - OCR Response Types
Owner: C
File: src/services/frontend/rx-live.ts
Request: Review continuationLines, continuationRequiresReview and reviewText.

## IR-07 - Adaptive Fallback Module
Owner: B
Request: Approve the module location and integration contract.

## Ownership Policy
- Member A does not modify B/C-owned files without approval.
- Integration requests remain pending until accepted by the owner.
- No database migration or production deployment.
- No automatic confirmation of OCR matching results.
