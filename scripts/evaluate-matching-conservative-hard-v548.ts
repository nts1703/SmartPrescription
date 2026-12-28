import assert from "node:assert/strict";
import {
    readFileSync,
    writeFileSync,
    mkdirSync
} from "node:fs";

import path from "node:path";
import { performance } from "node:perf_hooks";
import { distance as editDistance } from "fastest-levenshtein";

import {
    selectTopCandidates
} from "../src/lib/backend/matching-policy";

type CatalogItem = {
    id: string;
    name: string;
    nameNormalized: string;
    aliases: string[];
    attribute: string | null;
    isActive: boolean;
    dataVersionId: string;
};

type TestCase = {
    id: string;
    category: string;
    query: string;
    attribute: string | null;
    expectedIds: string[];
    requiresReview: boolean;
    synthetic: boolean;
};

const datasetDir = path.resolve(
    "data/evaluation/matching-hard-negative"
);

const THRESHOLD = Number(process.argv[2] ?? "0.75");
assert.ok(Number.isFinite(THRESHOLD) && THRESHOLD >= 0 && THRESHOLD <= 1);
const RELATIVE_SCORE_GAP = 0.05;

const outputDir = path.resolve(
    "data/evaluation/results",
    "matching_v548_conservative_hard_" + THRESHOLD + "_" +
    new Date().toISOString().replace(/[:.]/g, "-")
);

function readJson<T>(file: string): T {
    return JSON.parse(
        readFileSync(file, "utf8")
            .replace(/^\uFEFF/, "")
    ) as T;
}

const catalog = readJson<CatalogItem[]>(
    path.join(datasetDir, "catalog.json")
);

const samples = readJson<TestCase[]>(
    path.join(datasetDir, "manifest.json")
);

assert.equal(catalog.length, 40);
assert.equal(samples.length, 200);

assert.equal(
    new Set(catalog.map(c => c.id)).size,
    catalog.length
);

assert.equal(
    new Set(samples.map(s => s.id)).size,
    samples.length
);

assert.ok(
    catalog.every(c =>
        c.id.startsWith("SYN-H-") &&
        c.dataVersionId === "SYNTHETIC-V548-HARD" &&
        Array.isArray(c.aliases)
    ),
    "Synthetic catalog required"
);

assert.ok(
    samples.every(s =>
        s.synthetic === true &&
        s.requiresReview === true
    ),
    "Synthetic review fixtures required"
);

const catalogIds = new Set(
    catalog.map(c => c.id)
);

assert.ok(
    samples.every(s =>
        s.expectedIds.every(id => catalogIds.has(id))
    ),
    "Invalid expected IDs"
);

const normalize = (value: string): string =>
    value.normalize("NFC")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ");

const eligibleCatalog = catalog.filter(
    item => item.isActive
);

function similarity(
    a: string,
    b: string
): number {
    const length = Math.max(a.length, b.length);

    if (length === 0) return 0;

    return Number(
        (1 - editDistance(a, b) / length)
            .toFixed(6)
    );
}

function matchSynthetic(
    rawQuery: string,
    attribute: string | null
) {
    const query = normalize(rawQuery);

    const exact = eligibleCatalog.filter(
        item =>
            normalize(item.nameNormalized) === query
    );

    const alias = eligibleCatalog.filter(
        item => item.aliases.some(
            value => normalize(value) === query
        )
    );

    const direct = [...exact, ...alias];

    const method = direct.length > 0
        ? "EXACT_OR_ALIAS"
        : "FUZZY";

    const ranked = direct.length > 0
        ? direct.map(item => ({
            id: item.id,
            name: item.name,
            attribute: item.attribute,
            score: 1
        }))
        : eligibleCatalog.map(item => ({
            id: item.id,
            name: item.name,
            attribute: item.attribute,
            score: similarity(
                query,
                normalize(item.nameNormalized)
            )
        })).filter(
            item => item.score >= THRESHOLD
        );

    const filtered = attribute !== null
        ? ranked.filter(item =>
            item.attribute !== null &&
            normalize(item.attribute) ===
                normalize(attribute)
        )
        : ranked;

    const bestScore = filtered.reduce(
        (best, item) => Math.max(best, item.score), 0
    );
    const adaptiveThreshold = Math.max(
        THRESHOLD, bestScore - RELATIVE_SCORE_GAP
    );
    const shortlisted = method === "FUZZY"
        ? filtered.filter(item => item.score + 1e-9 >= adaptiveThreshold)
        : filtered;
    const diagnosticCandidates = selectTopCandidates(shortlisted);

    const candidates = method === "FUZZY"
        ? []
        : diagnosticCandidates;

    const status = candidates.length === 0
        ? "UNKNOWN"
        : candidates.length === 1
            ? "SINGLE_CANDIDATE"
            : "AMBIGUOUS";

    return {
        method,
        status,
        candidates, diagnosticCandidates,

        // Offline simulation only.
        requiresReview: true,
        isConfirmed: false
    };
}

function evaluate(sample: TestCase) {
    const started = performance.now();

    const result = matchSynthetic(
        sample.query,
        sample.attribute
    );

    const predictedIds = result.candidates.map(
        item => item.id
    );

    const expected = new Set(
        sample.expectedIds
    );

    const tp = predictedIds.filter(
        id => expected.has(id)
    ).length;

    const fp = predictedIds.length - tp;
    const fn = expected.size - tp;

    const expectedStatus = expected.size === 0
        ? "UNKNOWN"
        : expected.size === 1
            ? "SINGLE_CANDIDATE"
            : "AMBIGUOUS";

    return {
        id: sample.id,
        category: sample.category,
        query: sample.query,
        attribute: sample.attribute,
        method: result.method,

        expectedIds: sample.expectedIds,
        predictedIds,

        expectedStatus,
        actualStatus: result.status,

        statusMatch:
            result.status === expectedStatus,

        tp,
        fp,
        fn,

        top1Hit:
            predictedIds.length > 0 &&
            expected.has(predictedIds[0]),

        top3Hit: predictedIds.slice(0, 3).some(id => expected.has(id)),

        exactSetMatch:
            fp === 0 && fn === 0,

        unknownRejected:
            expected.size === 0 &&
            predictedIds.length === 0,

        requiresReview: result.requiresReview,
        isConfirmed: result.isConfirmed,

        candidates: result.candidates, diagnosticCandidates: result.diagnosticCandidates,

        processingMs:
            performance.now() - started
    };
}

const details = samples.map(evaluate);

type Detail = typeof details[number];

function percent(
    numerator: number,
    denominator: number
): number | null {
    if (denominator === 0) return null;

    return Number(
        (numerator / denominator * 100)
            .toFixed(4)
    );
}

function summarize(
    category: string,
    rows: Detail[]
) {
    const known = rows.filter(
        row => row.expectedIds.length > 0
    );

    const unknown = rows.filter(
        row => row.expectedIds.length === 0
    );

    const ambiguous = rows.filter(
        row => row.expectedIds.length > 1
    );

    const tp = rows.reduce(
        (sum, row) => sum + row.tp, 0
    );

    const fp = rows.reduce(
        (sum, row) => sum + row.fp, 0
    );

    const fn = rows.reduce(
        (sum, row) => sum + row.fn, 0
    );

    const times = rows.map(
        row => row.processingMs
    ).sort((a, b) => a - b);

    return {
        category,
        samples: rows.length,

        top1Accuracy: percent(
            known.filter(row => row.top1Hit).length,
            known.length
        ),

        top3Accuracy: percent(
            known.filter(row => row.top3Hit).length,
            known.length
        ),

        precision: percent(tp, tp + fp),
        recall: percent(tp, tp + fn),

        f1: percent(
            2 * tp,
            2 * tp + fp + fn
        ),

        exactSetAccuracy: percent(
            rows.filter(row => row.exactSetMatch).length,
            rows.length
        ),

        statusAccuracy: percent(
            rows.filter(row => row.statusMatch).length,
            rows.length
        ),

        unknownRejectionRate: percent(
            unknown.filter(
                row => row.unknownRejected
            ).length,
            unknown.length
        ),

        ambiguousPreservationRate: percent(
            ambiguous.filter(row =>
                row.actualStatus === "AMBIGUOUS"
            ).length,
            ambiguous.length
        ),

        extraCandidates: fp,
        missingCandidates: fn,

        simulatedReviewCoverage: percent(
            rows.filter(
                row => row.requiresReview
            ).length,
            rows.length
        ),

        simulatedAutoConfirmed: rows.filter(
            row => row.isConfirmed
        ).length,

        failedSamples: rows.filter(
            row => !row.exactSetMatch
        ).length,

        averageProcessingMs: Number(
            (
                times.reduce(
                    (sum, time) => sum + time, 0
                ) / times.length
            ).toFixed(6)
        ),

        p95ProcessingMs: Number(
            times[
                Math.ceil(times.length * 0.95) - 1
            ].toFixed(6)
        )
    };
}

const categories = [
    ...new Set(samples.map(s => s.category))
];

const summary = [
    summarize("ALL", details),

    ...categories.map(category =>
        summarize(
            category,
            details.filter(
                row => row.category === category
            )
        )
    )
];

const failures = details.filter(
    row => !row.exactSetMatch ||
           !row.statusMatch
);

mkdirSync(outputDir, { recursive: true });

function saveJson(
    filename: string,
    value: unknown
) {
    writeFileSync(
        path.join(outputDir, filename),
        JSON.stringify(value, null, 2),
        "utf8"
    );
}

saveJson(
    "matching_hybrid_details.json",
    details
);

saveJson(
    "matching_hybrid_summary.json",
    summary
);

saveJson(
    "matching_hybrid_failures.json",
    failures
);

console.log("\n===== V548 HYBRID MATCHING =====");

console.table(
    summary.map(row => ({
        category: row.category,
        samples: row.samples,
        top1: row.top1Accuracy,
        top3: row.top3Accuracy,
        precision: row.precision,
        recall: row.recall,
        f1: row.f1,
        exactSet: row.exactSetAccuracy,
        failed: row.failedSamples
    }))
);

console.log("\n===== STATUS EVALUATION =====");

console.table(
    summary.map(row => ({
        category: row.category,
        statusAccuracy: row.statusAccuracy,
        unknownRejection: row.unknownRejectionRate,
        ambiguousPreservation: row.ambiguousPreservationRate,
        simulatedReview: row.simulatedReviewCoverage,
        simulatedAutoConfirmed: row.simulatedAutoConfirmed
    }))
);

console.log("Threshold:", THRESHOLD);
console.log("Relative score gap:", RELATIVE_SCORE_GAP);
console.log("Catalog records:", catalog.length);
console.log("Evaluated samples:", details.length);
console.log("Failed samples:", failures.length);
console.log("Output directory:", outputDir);
console.log("HYBRID BENCHMARK EXECUTION: COMPLETED");

