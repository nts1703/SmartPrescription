
import {
    readFileSync,
    writeFileSync,
    mkdirSync
} from "node:fs";

import path from "node:path";
import { performance } from "node:perf_hooks";

import { distance as editDistance }
    from "fastest-levenshtein";

import { selectTopCandidates }
    from "../src/lib/backend/matching-policy";

type CatalogItem = {
    id: string;
    name: string;
    nameNormalized: string;
    aliases: string[];
    attribute: string;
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
    "data/evaluation/matching"
);

const outputDir = path.resolve(
    "data/evaluation/results",
    "matching_v548_fuzzy_" +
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

if (catalog.length !== 70 || samples.length !== 300) {
    throw new Error("Unexpected dataset size");
}

if (
    samples.some(s => !s.synthetic) ||
    catalog.some(c =>
        !c.id.startsWith("SYN-") ||
        c.dataVersionId !== "SYNTHETIC-V548"
    )
) {
    throw new Error("Synthetic fixtures only");
}

const eligibleCatalog = catalog.filter(
    item => item.isActive
);

const normalize = (value: string): string =>
    value.normalize("NFC")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ");

const selectedSamples = samples.filter(
    sample => [
        "typo_one",
        "typo_two",
        "unknown"
    ].includes(sample.category)
);

if (selectedSamples.length !== 110) {
    throw new Error("Expected 110 fuzzy samples");
}

const thresholds = [
    0.60,
    0.65,
    0.70,
    0.75,
    0.80,
    0.85,
    0.90,
    0.95
];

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

function evaluate(
    sample: TestCase,
    threshold: number
) {
    const started = performance.now();

    const query = normalize(sample.query);

    const ranked = eligibleCatalog
        .map(item => ({
            id: item.id,
            name: item.name,
            score: similarity(
                query,
                normalize(item.nameNormalized)
            )
        }))
        .filter(item =>
            item.score >= threshold
        );

    const candidates = selectTopCandidates(ranked);

    const predictedIds = candidates.map(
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

    return {
        id: sample.id,
        category: sample.category,
        query: sample.query,
        threshold,
        expectedIds: sample.expectedIds,
        predictedIds,
        candidates,
        tp,
        fp,
        fn,

        top1Hit:
            predictedIds.length > 0 &&
            expected.has(predictedIds[0]),

        top3Hit: tp > 0,

        exactSetMatch:
            fp === 0 && fn === 0,

        unknownRejected:
            expected.size === 0 &&
            predictedIds.length === 0,

        processingMs:
            performance.now() - started
    };
}

const details = thresholds.flatMap(
    threshold => selectedSamples.map(
        sample => evaluate(sample, threshold)
    )
);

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
    threshold: number,
    category: string,
    rows: Detail[]
) {
    const known = rows.filter(
        row => row.expectedIds.length > 0
    );

    const unknown = rows.filter(
        row => row.expectedIds.length === 0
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

    const p95 = times.length
        ? times[Math.ceil(times.length * 0.95) - 1]
        : 0;

    return {
        threshold,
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

        unknownRejectionRate: percent(
            unknown.filter(
                row => row.unknownRejected
            ).length,
            unknown.length
        ),

        unknownFalsePositiveRate: percent(
            unknown.filter(
                row => !row.unknownRejected
            ).length,
            unknown.length
        ),

        failedSamples: rows.filter(
            row => !row.exactSetMatch
        ).length,

        averageProcessingMs: Number(
            (
                times.reduce(
                    (sum, time) => sum + time,
                    0
                ) / times.length
            ).toFixed(6)
        ),

        p95ProcessingMs: Number(
            p95.toFixed(6)
        )
    };
}

const categories = [
    "ALL",
    "typo_one",
    "typo_two",
    "unknown"
];

const summary = thresholds.flatMap(
    threshold => categories.map(
        category => summarize(
            threshold,
            category,
            details.filter(row =>
                row.threshold === threshold &&
                (
                    category === "ALL" ||
                    row.category === category
                )
            )
        )
    )
);

const failures = details.filter(
    row => !row.exactSetMatch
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
    "matching_fuzzy_details.json",
    details
);

saveJson(
    "matching_fuzzy_summary.json",
    summary
);

saveJson(
    "matching_fuzzy_failures.json",
    failures
);

console.log("\n===== V548 FUZZY BENCHMARK =====");

console.table(
    summary.filter(row => row.category === "ALL")
);

console.log("\n===== CATEGORY SUMMARY =====");

console.table(
    summary.filter(row => row.category !== "ALL")
);

console.log("Catalog records:", catalog.length);
console.log("Selected samples:", selectedSamples.length);
console.log("Thresholds:", thresholds.length);
console.log("Total evaluations:", details.length);
console.log("Failed evaluations:", failures.length);
console.log("Output directory:", outputDir);
console.log("BENCHMARK EXECUTION: COMPLETED");
