
import assert from 'node:assert/strict';
import {
    readFileSync,
    writeFileSync,
    mkdirSync
} from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { distance } from 'fastest-levenshtein';

import {
    adaptiveFallback,
    ADAPTIVE_POLICY_VERSION
} from '../src/lib/backend/adaptive-fallback';

type CatalogItem = {
    id: string;
    name: string;
    nameNormalized: string;
    aliases: string[];
    attribute: string | null;
    isActive: boolean;
};

type Sample = {
    id: string;
    category: string;
    query: string;
    attribute: string | null;
    expectedIds: string[];
    synthetic: boolean;
};

const datasets = [
    {
        name: 'INDEPENDENT',
        folder: 'matching-independent',
        expectedCount: 200
    },
    {
        name: 'HARD_NEGATIVE',
        folder: 'matching-hard-negative',
        expectedCount: 200
    }
];

function readJson<T>(file: string): T {
    return JSON.parse(
        readFileSync(file, 'utf8')
            .replace(/^\uFEFF/, '')
    ) as T;
}

function normalize(value: string): string {
    return value.normalize('NFC')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ');
}

function similarity(a: string, b: string): number {
    const length = Math.max(a.length, b.length);

    if (length === 0) return 0;

    return 1 - distance(a, b) / length;
}

// Candidate generation uses observable inputs only.
// No expectedIds or category labels are accepted.
function generateCandidates(
    query: string,
    attribute: string | null,
    catalog: CatalogItem[]
) {
    const normalizedQuery = normalize(query);

    if (!normalizedQuery) return [];

    return catalog
        .filter(item => item.isActive)
        .map(item => {
            const names = [
                item.name,
                item.nameNormalized,
                ...item.aliases
            ].map(normalize);

            const exact = names.includes(normalizedQuery);

            const score = exact
                ? 1
                : Math.max(
                    ...names.map(name =>
                        similarity(normalizedQuery, name)
                    )
                );

            const strengthComparison =
                attribute === null || item.attribute === null
                    ? 'UNKNOWN'
                    : normalize(attribute) ===
                      normalize(item.attribute)
                        ? 'COMPATIBLE'
                        : 'INCOMPATIBLE';

            return {
                id: item.id,
                score,
                matchMethod: 'HYBRID_V541',
                strengthComparison,

                // Existing datasets contain no
                // independent identity evidence.
                independentEvidence: 'MISSING' as const
            };
        });
}

function evaluate(
    sample: Sample,
    catalog: CatalogItem[]
) {
    const started = performance.now();

    const candidates = generateCandidates(
        sample.query,
        sample.attribute,
        catalog
    );

    // Call the actual implementation.
    const result = adaptiveFallback(candidates);

    const processingMs = performance.now() - started;

    // Ground truth is used only after prediction.
    const expected = new Set(sample.expectedIds);

    const predicted = result.candidates.map(
        candidate => candidate.id
    );

    const tp = predicted.filter(
        id => expected.has(id)
    ).length;

    const fp = predicted.length - tp;
    const fn = expected.size - tp;

    const expectedStatus = expected.size === 0
        ? 'UNKNOWN'
        : expected.size === 1
            ? 'SINGLE_CANDIDATE'
            : 'AMBIGUOUS';

    return {
        id: sample.id,
        category: sample.category,
        query: sample.query,

        expectedIds: sample.expectedIds,
        predictedIds: predicted,

        expectedStatus,
        actualStatus: result.status,

        tp,
        fp,
        fn,

        exactSetMatch: fp === 0 && fn === 0,
        statusMatch: result.status === expectedStatus,

        unknownRejected:
            expected.size === 0 &&
            predicted.length === 0,

        requiresReview: result.requiresReview,
        isConfirmed: result.isConfirmed,

        diagnosticCount:
            result.diagnosticCandidates.length,

        threshold: result.threshold,
        processingMs
    };
}

type Detail = ReturnType<typeof evaluate>;

function percent(
    numerator: number,
    denominator: number
): number | null {
    if (denominator === 0) return null;

    return Number(
        (numerator / denominator * 100).toFixed(4)
    );
}

function summarize(
    dataset: string,
    category: string,
    rows: Detail[]
) {
    const tp = rows.reduce((sum, r) => sum + r.tp, 0);
    const fp = rows.reduce((sum, r) => sum + r.fp, 0);
    const fn = rows.reduce((sum, r) => sum + r.fn, 0);

    const unknown = rows.filter(
        r => r.expectedIds.length === 0
    );

    const ambiguous = rows.filter(
        r => r.expectedIds.length > 1
    );

    const times = rows.map(r => r.processingMs)
        .sort((a, b) => a - b);

    return {
        dataset,
        category,
        samples: rows.length,

        precision: percent(tp, tp + fp),
        recall: percent(tp, tp + fn),
        f1: percent(2 * tp, 2 * tp + fp + fn),

        exactSetAccuracy: percent(
            rows.filter(r => r.exactSetMatch).length,
            rows.length
        ),

        statusAccuracy: percent(
            rows.filter(r => r.statusMatch).length,
            rows.length
        ),

        unknownRejection: percent(
            unknown.filter(r => r.unknownRejected).length,
            unknown.length
        ),

        falsePositiveRate: percent(
            unknown.filter(r => r.predictedIds.length > 0).length,
            unknown.length
        ),

        ambiguityPreservation: percent(
            ambiguous.filter(r =>
                r.actualStatus === 'AMBIGUOUS'
            ).length,
            ambiguous.length
        ),

        extraCandidates: fp,
        missingCandidates: fn,

        reviewCoverage: percent(
            rows.filter(r => r.requiresReview).length,
            rows.length
        ),

        autoConfirmed: rows.filter(
            r => r.isConfirmed
        ).length,

        failedSamples: rows.filter(
            r => !r.exactSetMatch || !r.statusMatch
        ).length,

        p95ProcessingMs: Number(
            (times[Math.ceil(times.length * 0.95) - 1] ?? 0)
                .toFixed(6)
        )
    };
}

const outputDir = path.resolve(
    'data/evaluation/results',
    'matching_round1_v550_' +
    new Date().toISOString().replace(/[:.]/g, '-')
);

mkdirSync(outputDir, { recursive: true });

const allDetails: Detail[] = [];
const allSummaries: ReturnType<typeof summarize>[] = [];

for (const dataset of datasets) {
    const folder = path.resolve(
        'data/evaluation',
        dataset.folder
    );

    const catalog = readJson<CatalogItem[]>(
        path.join(folder, 'catalog.json')
    );

    const samples = readJson<Sample[]>(
        path.join(folder, 'manifest.json')
    );

    assert.equal(samples.length, dataset.expectedCount);

    const catalogIds = new Set(catalog.map(c => c.id));

    assert.equal(catalogIds.size, catalog.length);
    assert.equal(
        new Set(samples.map(s => s.id)).size,
        samples.length
    );

    assert.ok(catalog.every(c => c.id.startsWith('SYN-')));
    assert.ok(samples.every(s => s.synthetic === true));

    assert.ok(samples.every(s =>
        s.expectedIds.every(id => catalogIds.has(id))
    ));

    const details = samples.map(
        sample => evaluate(sample, catalog)
    );

    const categories = [
        ...new Set(details.map(r => r.category))
    ];

    const summaries = [
        summarize(dataset.name, 'ALL', details),
        ...categories.map(category =>
            summarize(
                dataset.name,
                category,
                details.filter(r => r.category === category)
            )
        )
    ];

    allDetails.push(...details);
    allSummaries.push(...summaries);
}

allSummaries.unshift(
    summarize('COMBINED', 'ALL', allDetails)
);

const failures = allDetails.filter(
    r => !r.exactSetMatch ||
         !r.statusMatch ||
         !r.requiresReview ||
         r.isConfirmed
);

const safetyViolations = allDetails.filter(
    r => !r.requiresReview ||
         r.isConfirmed ||
         r.predictedIds.length > 3
);

function saveJson(name: string, value: unknown) {
    writeFileSync(
        path.join(outputDir, name),
        JSON.stringify(value, null, 2),
        'utf8'
    );
}

saveJson('summary.json', allSummaries);
saveJson('details.json', allDetails);
saveJson('failures.json', failures);
saveJson('safety_violations.json', safetyViolations);

saveJson('metadata.json', {
    policyVersion: ADAPTIVE_POLICY_VERSION,
    synthetic: true,
    independentEvidenceAvailable: false,
    actualPolicyModule: true,
    actualOcrPipeline: false,
    clinicalValidation: false,
    totalSamples: allDetails.length,
    safetyViolations: safetyViolations.length
});

console.log('\n===== ROUND 1 MATCHING BENCHMARK =====');
console.log('Policy:', ADAPTIVE_POLICY_VERSION);

console.table(allSummaries);

console.log('Evaluated samples:', allDetails.length);
console.log('Failed samples:', failures.length);
console.log('Safety violations:', safetyViolations.length);
console.log('Output directory:', outputDir);

assert.equal(allDetails.length, 400);
assert.equal(safetyViolations.length, 0);

console.log('BENCHMARK EXECUTION: COMPLETED');
