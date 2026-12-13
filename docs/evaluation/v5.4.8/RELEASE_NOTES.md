# V5.4.8 - Hybrid Matching Evaluation

## Release scope

- Synthetic matching dataset generation.
- Hybrid matching benchmark.
- Independent dataset evaluation.
- Threshold sensitivity analysis.
- Hard negative evaluation.
- Conservative fallback evaluation.
- Development acceptance.

## Experimental results

| Method | Independent F1 | Hard Negative F1 |
|---|---:|---:|
| Hybrid 0.75 | 98.4547% | 66.6667% |
| Hybrid 0.60 | 100% | 66.6667% |
| Conservative | 78.9474% | 100% |

## Dataset coverage

- Original dataset: 300 synthetic samples.
- Independent dataset: 200 synthetic samples.
- Hard negative dataset: 200 synthetic samples.

## Backend policy

- Existing backend thresholds retained.
- Maximum three candidate suggestions.
- Strength compatibility filtering retained.
- Mandatory manual review.
- No automatic OCR confirmation.
- No database migration.
- No authentication changes.

## Known limitations

- Similar strings may represent different entities.
- Hybrid matching can produce false-positive candidates.
- Conservative fallback reduces recall.
- Adaptive fallback remains experimental.
- Offline benchmarks differ from the live backend.
- Benchmark review flags are simulated.
- Production authentication remains restricted.
- No clinical validation has been performed.
- The system is not intended to make treatment decisions.

## Development acceptance

User-reported checklist: 10/10.

## Regression verification

Regression checks passed: 18/18

| Command | Status | Exit code |
|---|---|---|
| typecheck | PASS | 0 |
| test:backend | PASS | 0 |
| test:backend:identity | PASS | 0 |
| test:backend:reset | PASS | 0 |
| test:backend:all | PASS | 0 |
| test:backend:account | PASS | 0 |
| test:backend:access | PASS | 0 |
| test:backend:matching | PASS | 0 |
| test:backend:image-quality | PASS | 0 |
| test:backend:ocr-fields | PASS | 0 |
| test:backend:strength | PASS | 0 |
| test:backend:verified-risk | PASS | 0 |
| test:backend:verified-analysis | PASS | 0 |
| test:backend:dosage-assessment | PASS | 0 |
| test:backend:history | PASS | 0 |
| test:backend:catalog-governance | PASS | 0 |
| test:backend:ocr-lines | PASS | 0 |
| build | PASS | 0 |
