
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
    "data/evaluation/matching"
);

const outputDir = path.resolve(
    "data/evaluation/results",
    "matching_v548_attribute_" +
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

if (
    catalog.length !== 70 ||
    samples.length !== 300
) {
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

const normalize = (value: string): string =>
    value.normalize("NFC")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ");

const eligibleCatalog = catalog.filter(
    item => item.isActive
);

const attributeCases = samples.filter(
    sample => sample.category === "attribute"
);

if (attributeCases.length !== 40) {
    throw new Error("Expected 40 attribute cases");
}

if (
    attributeCases.some(sample =>
        !sample.attribute ||
        !sample.requiresReview ||
        sample.expectedIds.length !== 1
    )
) {
    throw new Error("Invalid attribute fixtures");
}

function evaluate(
    sample: TestCase,
    useAttribute: boolean
) {
    const started = performance.now();

    const query = normalize(sample.query);

    const observedAttribute = sample.attribute
        ? normalize(sample.attribute)
        : null;

    const nameCandidates = eligibleCatalog.filter(
        item =>
            normalize(item.nameNormalized) === query
    );

    const filteredCandidates =
        useAttribute && observedAttribute !== null
            ? nameCandidates.filter(item =>
                item.attribute !== null &&
                normalize(item.attribute) ===
                    observedAttribute
            )
            : nameCandidates;

    const candidates = filteredCandidates
        .sort((a, b) => a.id.localeCompare(b.id))
        .slice(0, 3);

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
        query: sample.query,
        attribute: sample.attribute,

        method: useAttribute
            ? "NAME_AND_ATTRIBUTE"
            : "NAME_ONLY",

        expectedIds: sample.expectedIds,
        predictedIds,

        candidateCount: predictedIds.length,

        tp,
        fp,
        fn,

        top1Hit:
            predictedIds.length > 0 &&
            expected.has(predictedIds[0]),

        top3Hit: tp > 0,

        exactSetMatch:
            fp === 0 && fn === 0,

        processingMs:
            performance.now() - started
    };
}

const details = [
    ...attributeCases.map(
        sample => evaluate(sample, false)
    ),

    ...attributeCases.map(
        sample => evaluate(sample, true)
    )
];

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
    method: string,
    rows: Detail[]
) {
    const tp = rows.reduce(
        (sum, row) => sum + row.tp, 0
    );

    const fp = rows.reduce(
        (sum, row) => sum + row.fp, 0
    );

    const fn = rows.reduce(
        (sum, row) => sum + row.fn, 0
    );

    const times = rows
        .map(row => row.processingMs)
        .sort((a, b) => a - b);

    return {
        method,
        samples: rows.length,

        top1Accuracy: percent(
            rows.filter(row => row.top1Hit).length,
            rows.length
        ),

        top3Accuracy: percent(
            rows.filter(row => row.top3Hit).length,
            rows.length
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

        extraCandidates: fp,
        missingCandidates: fn,

        failedSamples: rows.filter(
            row => !row.exactSetMatch
        ).length,

        averageCandidates: Number(
            (
                rows.reduce(
                    (sum, row) =>
                        sum + row.candidateCount,
                    0
                ) / rows.length
            ).toFixed(4)
        ),

        averageProcessingMs: Number(
            (
                times.reduce(
                    (sum, time) => sum + time,
                    0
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

const methods = [
    "NAME_ONLY",
    "NAME_AND_ATTRIBUTE"
];

const summary = methods.map(method =>
    summarize(
        method,
        details.filter(
            row => row.method === method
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
    "matching_attribute_details.json",
    details
);

saveJson(
    "matching_attribute_summary.json",
    summary
);

saveJson(
    "matching_attribute_failures.json",
    failures
);

console.log(
    "\n===== V548 ATTRIBUTE BENCHMARK ====="
);

console.table(summary);

console.log("Catalog records:", catalog.length);
console.log("Attribute cases:", attributeCases.length);
console.log("Methods:", methods.length);
console.log("Total evaluations:", details.length);
console.log("Failed evaluations:", failures.length);
console.log("Output directory:", outputDir);
console.log("BENCHMARK EXECUTION: COMPLETED");
