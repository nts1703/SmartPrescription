
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

import {
    candidateLines,
    extractObservedDrugName
} from '../src/lib/backend/ocr';

import {
    parseOcrFields
} from '../src/lib/backend/ocr-field-parser';

const VERSION = 'V547';

const METHODS = [
    'RAW',
    'PREPROCESSED',
    'ADAPTIVE_V534'
];

const CONDITIONS = [
    'clear',
    'rotated',
    'blurred',
    'dark',
    'low_resolution'
];

const datasetDir = path.resolve(
    'data/evaluation/ocr'
);

const resultsDir = path.resolve(
    'data/evaluation/results'
);

// Pin exact benchmark sources for reproducibility.

const ocrSource =
    'ocr_v534_2026-12-11T09-36-21-901Z';

const qualitySource =
    'ocr_quality_v547_2026-12-12T06-09-38-838Z';

type ManifestEntry = {
    id: string;
    condition: string;
    expectedDrugNames: string[];
    synthetic: boolean;
};

type OcrEntry = {
    id: string;
    condition: string;
    method: string;
    status: string;
    prediction: string;
    confidence: number | null;
    processingMs: number;
};

type QualityEntry = {
    id: string;
    condition: string;
    accepted: boolean;
    reasons: string[];
    processingMs: number;
};

type ParserRow = {
    id: string;
    method: string;
    condition: string;
    qualityAccepted: boolean;
    qualityReasons: string[];
    executionSuccessful: boolean;
    emptyPrediction: boolean;
    expectedRows: number;
    predictedRows: number;
    tp: number;
    fp: number;
    fn: number;
    reviewRows: number;
    unexpectedFieldValues: number;
    exactDocument: boolean;
    confidence: number | null;
    ocrProcessingMs: number;
    qualityProcessingMs: number;
    parserProcessingMs: number;
};

function readJson<T>(file: string): T {
    return JSON.parse(
        fs.readFileSync(file, 'utf8')
            .replace(/^\uFEFF/, '')
    ) as T;
}

function normalize(value: string): string {
    return value
        .normalize('NFC')
        .toLowerCase()
        .trim()
        .replace(/\s+/g, ' ');
}

function round(value: number): number {
    return Number(value.toFixed(4));
}

function percent(
    numerator: number,
    denominator: number
): number | null {
    return denominator === 0
        ? null
        : round(100 * numerator / denominator);
}

function average(values: number[]): number | null {
    if (!values.length) return null;

    return round(
        values.reduce((sum, value) => sum + value, 0)
        / values.length
    );
}

function compareNames(
    expected: string[],
    predicted: string[]
) {
    const remaining = new Map<string, number>();

    for (const name of expected) {
        remaining.set(
            name,
            (remaining.get(name) ?? 0) + 1
        );
    }

    let tp = 0;
    let fp = 0;

    for (const name of predicted) {
        const count = remaining.get(name) ?? 0;

        if (count > 0) {
            tp++;
            remaining.set(name, count - 1);
        } else {
            fp++;
        }
    }

    return {
        tp,
        fp,
        fn: expected.length - tp
    };
}

function toCsv<T extends object>(
    rows: T[]
): string {
    if (!rows.length) return '';

    const headers = Object.keys(rows[0]);

    function escape(value: unknown) {
        const text = Array.isArray(value)
            ? value.join(' | ')
            : String(value ?? '');

        return '"' +
            text.replace(/"/g, '""') +
            '"';
    }

    return [
        headers.join(','),
        ...rows.map(row =>
            headers.map(key =>
                escape(
                    (row as Record<string, unknown>)[key]
                )
            ).join(',')
        )
    ].join('\n');
}

function validateSources(
    manifest: ManifestEntry[],
    ocr: OcrEntry[],
    quality: QualityEntry[]
) {
    if (
        !Array.isArray(manifest) ||
        !Array.isArray(ocr) ||
        !Array.isArray(quality)
    ) {
        throw new Error('Invalid source format');
    }

    if (
        manifest.length !== 50 ||
        ocr.length !== 150 ||
        quality.length !== 50
    ) {
        throw new Error(
            'Unexpected source record count'
        );
    }

    const manifestMap = new Map(
        manifest.map(item => [item.id, item])
    );

    const qualityMap = new Map(
        quality.map(item => [item.id, item])
    );

    if (
        manifestMap.size !== 50 ||
        qualityMap.size !== 50
    ) {
        throw new Error(
            'Duplicate manifest or quality IDs'
        );
    }

    const runKeys = new Set<string>();

    for (const item of manifest) {
        if (
            item.synthetic !== true ||
            !CONDITIONS.includes(item.condition) ||
            !Array.isArray(item.expectedDrugNames) ||
            item.expectedDrugNames.length !== 3 ||
            !item.expectedDrugNames.every(
                name => typeof name === 'string' &&
                    name.trim().length > 0
            )
        ) {
            throw new Error(
                `Invalid manifest: ${item.id}`
            );
        }

        const q = qualityMap.get(item.id);

        if (
            !q ||
            q.condition !== item.condition ||
            typeof q.accepted !== 'boolean' ||
            !Array.isArray(q.reasons) ||
            !Number.isFinite(q.processingMs) ||
            q.processingMs < 0
        ) {
            throw new Error(
                `Invalid quality record: ${item.id}`
            );
        }
    }

    for (const item of ocr) {
        const source = manifestMap.get(item.id);

        if (
            !source ||
            source.condition !== item.condition ||
            !METHODS.includes(item.method) ||
            typeof item.status !== 'string' ||
            !Number.isFinite(item.processingMs) ||
            item.processingMs < 0 ||
            (
                item.status === 'OK' &&
                typeof item.prediction !== 'string'
            )
        ) {
            throw new Error(
                `Invalid OCR record: ${item.id}`
            );
        }

        const key = `${item.id}|${item.method}`;

        if (runKeys.has(key)) {
            throw new Error(
                `Duplicate OCR run: ${key}`
            );
        }

        runKeys.add(key);
    }

    for (const item of manifest) {
        for (const method of METHODS) {
            if (
                !runKeys.has(`${item.id}|${method}`)
            ) {
                throw new Error(
                    `Missing OCR run: ${item.id}|${method}`
                );
            }
        }
    }

    return { manifestMap, qualityMap };
}

function summarize(
    scope: string,
    method: string,
    condition: string,
    rows: ParserRow[]
) {
    const sum = (
        getter: (row: ParserRow) => number
    ) => rows.reduce(
        (total, row) => total + getter(row),
        0
    );

    const tp = sum(row => row.tp);
    const fp = sum(row => row.fp);
    const fn = sum(row => row.fn);

    const expectedRows = sum(
        row => row.expectedRows
    );

    const predictedRows = sum(
        row => row.predictedRows
    );

    const reviewRows = sum(
        row => row.reviewRows
    );

    const successful = rows.filter(
        row => row.executionSuccessful
    ).length;

    const nonEmpty = rows.filter(
        row => row.executionSuccessful &&
            !row.emptyPrediction
    ).length;

    const exactDocuments = rows.filter(
        row => row.exactDocument
    ).length;

    const unexpectedFieldValues = sum(
        row => row.unexpectedFieldValues
    );

    return {
        scope,
        method,
        condition,
        samples: rows.length,
        successful,
        failed: rows.length - successful,
        nonEmpty,
        executionSuccessRate:
            percent(successful, rows.length),
        nonEmptyOutputRate:
            percent(nonEmpty, rows.length),
        expectedRows,
        predictedRows,
        tp,
        fp,
        fn,
        precision: percent(tp, tp + fp),
        recall: percent(tp, tp + fn),
        f1: percent(2 * tp, 2 * tp + fp + fn),
        exactDocuments,
        exactDocumentRate:
            percent(exactDocuments, rows.length),
        reviewCoverage:
            percent(reviewRows, predictedRows),
        unexpectedFieldValues,
        averageConfidence: average(
            rows
                .map(row => row.confidence)
                .filter(
                    (value): value is number =>
                        typeof value === 'number' &&
                        Number.isFinite(value)
                )
        ),
        averageOcrMs: average(
            rows.map(row => row.ocrProcessingMs)
        ),
        averageQualityMs: average(
            rows.map(row => row.qualityProcessingMs)
        ),
        averageParserMs: average(
            rows.map(row => row.parserProcessingMs)
        )
    };
}

function main() {
    console.log(
        'PARSER BENCHMARK V547'
    );

    const manifest = readJson<ManifestEntry[]>(
        path.join(datasetDir, 'manifest.json')
    );

    const ocr = readJson<OcrEntry[]>(
        path.join(
            resultsDir,
            ocrSource,
            'ocr_details.json'
        )
    );

    const quality = readJson<QualityEntry[]>(
        path.join(
            resultsDir,
            qualitySource,
            'quality_details.json'
        )
    );

    const {
        manifestMap,
        qualityMap
    } = validateSources(
        manifest,
        ocr,
        quality
    );

    console.log('SOURCE VALIDATION: PASS');

    const rows: ParserRow[] = [];

    for (const entry of ocr) {
        const sample = manifestMap.get(entry.id)!;
        const q = qualityMap.get(entry.id)!;

        const expected =
            sample.expectedDrugNames.map(normalize);

        const successful = entry.status === 'OK';

        const prediction =
            successful &&
            typeof entry.prediction === 'string'
                ? entry.prediction
                : '';

        const started = performance.now();

        const lines = candidateLines(prediction);

        const predicted = lines.map(line =>
            normalize(
                extractObservedDrugName(line.clean)
            )
        );

        let reviewRows = 0;
        let unexpectedFieldValues = 0;

        for (const line of lines) {
            const parsed = parseOcrFields(line.raw);

            // Only inspect structured field objects.

            const fields = Object.values(parsed).filter(
                (
                    value
                ): value is Extract<
                    (typeof parsed)[keyof typeof parsed],
                    {
                        value: unknown;
                        requiresReview: boolean;
                    }
                > =>
                    typeof value === 'object' &&
                    value !== null &&
                    'value' in value &&
                    'requiresReview' in value
            );

            if (
                fields.length > 0 &&
                fields.every(
                    field =>
                        field.requiresReview === true
                )
            ) {
                reviewRows++;
            }

            // This dataset contains names only.
            // Non-null structured values are unexpected.
            for (const field of fields) {
                if (
                    field.value !== null &&
                    field.value !== undefined
                ) {
                    unexpectedFieldValues++;
                }
            }
        }

        const parserProcessingMs = round(
            performance.now() - started
        );

        const comparison = compareNames(
            expected,
            predicted
        );

        rows.push({
            id: entry.id,
            method: entry.method,
            condition: entry.condition,
            qualityAccepted: q.accepted,
            qualityReasons: q.reasons,
            executionSuccessful: successful,
            emptyPrediction:
                prediction.trim().length === 0,
            expectedRows: expected.length,
            predictedRows: predicted.length,
            ...comparison,
            reviewRows,
            unexpectedFieldValues,
            exactDocument:
                successful &&
                comparison.fp === 0 &&
                comparison.fn === 0,
            confidence: entry.confidence ?? null,
            ocrProcessingMs: entry.processingMs,
            qualityProcessingMs: q.processingMs,
            parserProcessingMs
        });
    }

    const scopes = [
        {
            name: 'ALL_IMAGES',
            rows
        },
        {
            name: 'QUALITY_ACCEPTED',
            rows: rows.filter(
                row => row.qualityAccepted
            )
        }
    ];

    const summary = scopes.flatMap(scope =>
        METHODS.flatMap(method => {
            const methodRows = scope.rows.filter(
                row => row.method === method
            );

            return [
                summarize(
                    scope.name,
                    method,
                    'ALL',
                    methodRows
                ),
                ...CONDITIONS.map(condition =>
                    summarize(
                        scope.name,
                        method,
                        condition,
                        methodRows.filter(
                            row =>
                                row.condition === condition
                        )
                    )
                )
            ];
        })
    );

    const timestamp = new Date()
        .toISOString()
        .replace(/[:.]/g, '-');

    const output = path.join(
        resultsDir,
        `ocr_parser_v547_${timestamp}`
    );

    fs.mkdirSync(output, {
        recursive: true
    });

    const unexpectedRows = rows.filter(
        row => row.unexpectedFieldValues > 0
    );

    const reviewFailures = rows.filter(
        row => row.reviewRows !== row.predictedRows
    );

    const report = {
        version: VERSION,
        datasetType: 'SYNTHETIC',
        sourceOcrBenchmark: ocrSource,
        sourceQualityBenchmark: qualitySource,
        datasetImages: manifest.length,
        acceptedImages: quality.filter(
            row => row.accepted
        ).length,
        rejectedImages: quality.filter(
            row => !row.accepted
        ).length,
        evaluatedRuns: rows.length,
        acceptedRuns: rows.filter(
            row => row.qualityAccepted
        ).length,
        unexpectedFieldRows: unexpectedRows.length,
        reviewFailureRows: reviewFailures.length,
        summary
    };

    fs.writeFileSync(
        path.join(output, 'parser_details.json'),
        JSON.stringify(rows, null, 2),
        'utf8'
    );

    fs.writeFileSync(
        path.join(output, 'parser_summary.json'),
        JSON.stringify(report, null, 2),
        'utf8'
    );

    fs.writeFileSync(
        path.join(output, 'parser_details.csv'),
        '\uFEFF' + toCsv(rows),
        'utf8'
    );

    fs.writeFileSync(
        path.join(output, 'parser_summary.csv'),
        '\uFEFF' + toCsv(summary),
        'utf8'
    );

    console.table(
        summary
            .filter(row => row.condition === 'ALL')
            .map(row => ({
                Scope: row.scope,
                Method: row.method,
                Samples: row.samples,
                Precision: row.precision,
                Recall: row.recall,
                F1: row.f1,
                Exact: row.exactDocumentRate,
                Review: row.reviewCoverage,
                UnexpectedFields:
                    row.unexpectedFieldValues
            }))
    );

    console.log(
        'EVALUATED RUNS:',
        rows.length
    );

    console.log(
        'QUALITY ACCEPTED RUNS:',
        report.acceptedRuns
    );

    console.log(
        'UNEXPECTED FIELD ROWS:',
        unexpectedRows.length
    );

    console.log(
        'REVIEW FAILURE ROWS:',
        reviewFailures.length
    );

    console.log(
        'RESULT DIRECTORY:',
        output
    );

    if (
        unexpectedRows.length > 0 ||
        reviewFailures.length > 0
    ) {
        console.warn(
            'PARSER BENCHMARK COMPLETED WITH WARNINGS'
        );

        process.exitCode = 1;
    } else {
        console.log(
            'PARSER BENCHMARK COMPLETED'
        );
    }
}

try {
    main();
} catch (error) {
    console.error(
        'BENCHMARK FAILED:',
        error
    );

    process.exitCode = 1;
}
