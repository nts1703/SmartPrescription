
import {
    readFileSync,
    writeFileSync,
    mkdirSync
} from "node:fs";

import path from "node:path";
import { performance } from "node:perf_hooks";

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

const timestamp = new Date()
    .toISOString()
    .replace(/[:.]/g, "-");

const outputDir = path.resolve(
    "data/evaluation/results",
    `matching_v548_exact_${timestamp}`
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

if (samples.some(sample => !sample.synthetic)) {
    throw new Error("Only synthetic data is allowed");
}

const normalize = (value: string): string =>
    value.normalize("NFC")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ");

const eligibleCatalog = catalog.filter(
    item =>
        item.isActive &&
        item.dataVersionId === "SYNTHETIC-V548"
);

const selectedSamples = samples.filter(
    sample => [
        "exact",
        "format_variation",
        "ambiguous",
        "unknown"
    ].includes(sample.category)
);

const details = selectedSamples.map(sample => {
    const started = performance.now();

    const query = normalize(sample.query);

    const candidates = eligibleCatalog
        .filter(item =>
            item.nameNormalized === query
        )
        .sort((a, b) => a.id.localeCompare(b.id))
        .slice(0, 3);

    const predictedIds = candidates.map(
        item => item.id
    );

    const expected = new Set(sample.expectedIds);

    const tp = predictedIds.filter(
        id => expected.has(id)
    ).length;

    const fp = predictedIds.length - tp;
    const fn = expected.size - tp;

    const top1Hit =
        predictedIds.length > 0 &&
        expected.has(predictedIds[0]);

    const top3Hit = tp > 0;

    const exactSetMatch =
        fp === 0 && fn === 0;

    return {
        id: sample.id,
        category: sample.category,
        query: sample.query,
        expectedIds: sample.expectedIds,
        predictedIds,
        tp,
        fp,
        fn,
        top1Hit,
        top3Hit,
        exactSetMatch,
        unknownRejected:
            expected.size === 0 &&
            predictedIds.length === 0,
        processingMs:
            performance.now() - started
    };
});

type Detail = typeof details[number];

function percent(
    numerator: number,
    denominator: number
): number | null {
    if (denominator === 0) {
        return null;
    }

    return Number(
        (numerator / denominator * 100).toFixed(4)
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

    const tp = rows.reduce(
        (sum, row) => sum + row.tp, 0
    );

    const fp = rows.reduce(
        (sum, row) => sum + row.fp, 0
    );

    const fn = rows.reduce(
        (sum, row) => sum + row.fn, 0
    );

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

        unknownRejectionRate: percent(
            unknown.filter(
                row => row.unknownRejected
            ).length,
            unknown.length
        ),

        averageProcessingMs: Number(
            (
                rows.reduce(
                    (sum, row) =>
                        sum + row.processingMs,
                    0
                ) / rows.length
            ).toFixed(6)
        )
    };
}

const categories = [
    "exact",
    "format_variation",
    "ambiguous",
    "unknown"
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

saveJson("matching_details.json", details);
saveJson("matching_summary.json", summary);
saveJson("matching_failures.json", failures);

console.log("\n===== V548 EXACT BASELINE =====");

console.table(summary);

console.log("Catalog records:", catalog.length);
console.log("Dataset samples:", samples.length);
console.log("Evaluated samples:", details.length);
console.log("Failed samples:", failures.length);
console.log("Output directory:", outputDir);
console.log("BENCHMARK EXECUTION: COMPLETED");
