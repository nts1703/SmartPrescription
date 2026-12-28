
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

import {
    parseOcrFields
} from '../src/lib/backend/ocr-field-parser';

const FIELD_KEYS = [
    'strengthText',
    'quantity',
    'quantityUnit',
    'dosePerIntake',
    'doseUnit',
    'frequencyPerDay',
    'durationDays',
    'route',
    'usageText'
] as const;

type FieldKey = typeof FIELD_KEYS[number];

type FieldValue = string | number | null;

type Sample = {
    id: string;
    category: string;
    synthetic: boolean;
    raw: string;
    expected: Record<FieldKey, FieldValue>;
    indeterminateSchedule: boolean;
    requiresReview: boolean;
};

type FieldRow = {
    id: string;
    category: string;
    field: FieldKey;
    expected: FieldValue;
    actual: FieldValue;
    evidence: string | null;
    correct: boolean;
    expectedNull: boolean;
    actualNull: boolean;
    unexpectedValue: boolean;
    reviewPassed: boolean;
    confidencePassed: boolean;
};

type RecordRow = {
    id: string;
    category: string;
    rawText: string;
    exactRecord: boolean;
    rawPreserved: boolean;
    reviewPassed: boolean;
    confidencePassed: boolean;
    scheduleCorrect: boolean;
    incorrectFields: number;
    processingMs: number;
};

function round(n: number) {
    return Number(n.toFixed(4));
}

function percent(
    numerator: number,
    denominator: number
): number | null {
    return denominator === 0
        ? null
        : round(100 * numerator / denominator);
}

function readJson<T>(file: string): T {
    return JSON.parse(
        fs.readFileSync(file, 'utf8')
            .replace(/^\uFEFF/, '')
    ) as T;
}

function toCsv<T extends object>(rows: T[]) {
    if (!rows.length) return '';

    const headers = Object.keys(rows[0]);

    function escape(value: unknown) {
        return '"' +
            String(value ?? '').replace(/"/g, '""') +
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

function validateDataset(samples: Sample[]) {
    if (!Array.isArray(samples) || samples.length !== 100) {
        throw new Error('Expected 100 samples');
    }

    const ids = new Set<string>();

    for (const sample of samples) {
        if (
            typeof sample.id !== 'string' ||
            typeof sample.raw !== 'string' ||
            typeof sample.category !== 'string' ||
            sample.synthetic !== true ||
            sample.requiresReview !== true ||
            typeof sample.indeterminateSchedule !== 'boolean'
        ) {
            throw new Error('Invalid dataset record');
        }

        if (ids.has(sample.id)) {
            throw new Error(`Duplicate ID: ${sample.id}`);
        }

        ids.add(sample.id);

        for (const key of FIELD_KEYS) {
            if (
                !sample.expected ||
                !Object.prototype.hasOwnProperty.call(
                    sample.expected,
                    key
                )
            ) {
                throw new Error(
                    `Missing ground truth: ${sample.id}/${key}`
                );
            }

            const value = sample.expected[key];

            if (
                value !== null &&
                typeof value !== 'string' &&
                typeof value !== 'number'
            ) {
                throw new Error(
                    `Invalid field value: ${sample.id}/${key}`
                );
            }
        }
    }
}

function summarize(
    scope: string,
    rows: FieldRow[]
) {
    const total = rows.length;

    const correct = rows.filter(
        row => row.correct
    ).length;

    const expectedPresent = rows.filter(
        row => !row.expectedNull
    ).length;

    const actualPresent = rows.filter(
        row => !row.actualNull
    ).length;

    const truePositive = rows.filter(
        row => row.correct && !row.expectedNull
    ).length;

    const expectedNull = rows.filter(
        row => row.expectedNull
    ).length;

    const preservedNull = rows.filter(
        row => row.expectedNull && row.actualNull
    ).length;

    const unexpected = rows.filter(
        row => row.unexpectedValue
    ).length;

    const reviewPassed = rows.filter(
        row => row.reviewPassed
    ).length;

    const confidencePassed = rows.filter(
        row => row.confidencePassed
    ).length;

    const fp = actualPresent - truePositive;
    const fn = expectedPresent - truePositive;

    return {
        scope,
        total,
        correct,
        incorrect: total - correct,
        expectedPresent,
        actualPresent,
        expectedNull,
        preservedNull,
        unexpected,
        tp: truePositive,
        fp,
        fn,
        accuracy: percent(correct, total),
        precision: percent(
            truePositive,
            truePositive + fp
        ),
        recall: percent(
            truePositive,
            truePositive + fn
        ),
        f1: percent(
            2 * truePositive,
            2 * truePositive + fp + fn
        ),
        nullPreservationRate: percent(
            preservedNull,
            expectedNull
        ),
        unexpectedValueRate: percent(
            unexpected,
            expectedNull
        ),
        reviewCoverage: percent(
            reviewPassed,
            total
        ),
        confidenceIntegrity: percent(
            confidencePassed,
            total
        )
    };
}

function main() {
    const manifestPath = path.resolve(
        'data/evaluation/structured-fields/manifest.json'
    );

    const samples = readJson<Sample[]>(manifestPath);

    validateDataset(samples);

    console.log('DATASET VALIDATION: PASS');

    const fields: FieldRow[] = [];
    const records: RecordRow[] = [];

    for (const sample of samples) {
        const started = performance.now();

        const parsed = parseOcrFields(sample.raw);

        const processingMs = round(
            performance.now() - started
        );

        const currentFields: FieldRow[] = [];

        for (const key of FIELD_KEYS) {
            const field = parsed[key];

            const expected = sample.expected[key];
            const actual = field.value;

            const row: FieldRow = {
                id: sample.id,
                category: sample.category,
                field: key,
                expected,
                actual,
                evidence: field.raw,
                correct: actual === expected,
                expectedNull: expected === null,
                actualNull: actual === null,
                unexpectedValue:
                    expected === null && actual !== null,
                reviewPassed:
                    field.requiresReview === true,
                confidencePassed:
                    field.confidence === null
            };

            currentFields.push(row);
            fields.push(row);
        }

        const incorrectFields = currentFields.filter(
            row => !row.correct
        ).length;

        const scheduleCorrect =
            parsed.indeterminateSchedule ===
            sample.indeterminateSchedule;

        records.push({
            id: sample.id,
            category: sample.category,
            rawText: sample.raw,
            exactRecord:
                incorrectFields === 0 &&
                scheduleCorrect,
            rawPreserved:
                parsed.rawText === sample.raw,
            reviewPassed:
                parsed.requiresReview === true &&
                currentFields.every(
                    row => row.reviewPassed
                ),
            confidencePassed:
                currentFields.every(
                    row => row.confidencePassed
                ),
            scheduleCorrect,
            incorrectFields,
            processingMs
        });
    }

    const fieldSummary = [
        summarize('ALL', fields),
        ...FIELD_KEYS.map(key =>
            summarize(
                key,
                fields.filter(row => row.field === key)
            )
        )
    ];

    const categories = [
        ...new Set(samples.map(sample => sample.category))
    ];

    const categorySummary = categories.map(category =>
        summarize(
            category,
            fields.filter(
                row => row.category === category
            )
        )
    );

    const failures = fields.filter(
        row =>
            !row.correct ||
            !row.reviewPassed ||
            !row.confidencePassed
    );

    const recordFailures = records.filter(
        row =>
            !row.exactRecord ||
            !row.rawPreserved ||
            !row.reviewPassed ||
            !row.confidencePassed
    );

    const safetyFailures = records.filter(
        row =>
            !row.rawPreserved ||
            !row.reviewPassed ||
            !row.confidencePassed
    );

    const exactRecords = records.filter(
        row => row.exactRecord
    ).length;

    const report = {
        version: 'V547',
        datasetType: 'SYNTHETIC_TEXT',
        evaluationFunction: 'parseOcrFields',
        sourceManifest: manifestPath,
        samples: samples.length,
        evaluatedFields: fields.length,
        exactRecords,
        exactRecordRate: percent(
            exactRecords,
            records.length
        ),
        rawTextPreservationRate: percent(
            records.filter(
                row => row.rawPreserved
            ).length,
            records.length
        ),
        recordReviewCoverage: percent(
            records.filter(
                row => row.reviewPassed
            ).length,
            records.length
        ),
        scheduleAccuracy: percent(
            records.filter(
                row => row.scheduleCorrect
            ).length,
            records.length
        ),
        averageProcessingMs: round(
            records.reduce(
                (sum, row) => sum + row.processingMs,
                0
            ) / records.length
        ),
        failedFields: failures.length,
        failedRecords: recordFailures.length,
        safetyFailureRecords: safetyFailures.length,
        fieldSummary,
        categorySummary
    };

    const timestamp = new Date()
        .toISOString()
        .replace(/[:.]/g, '-');

    const output = path.resolve(
        'data/evaluation/results',
        `ocr_fields_v547_${timestamp}`
    );

    fs.mkdirSync(output, { recursive: true });

    function writeJson(name: string, data: unknown) {
        fs.writeFileSync(
            path.join(output, name),
            JSON.stringify(data, null, 2),
            'utf8'
        );
    }

    function writeCsv<T extends object>(
        name: string,
        data: T[]
    ) {
        fs.writeFileSync(
            path.join(output, name),
            '\uFEFF' + toCsv(data),
            'utf8'
        );
    }

    writeJson('fields_details.json', {
        fields,
        records
    });

    writeJson('fields_summary.json', report);

    writeJson('fields_failures.json', {
        fields: failures,
        records: recordFailures
    });

    writeCsv('fields_details.csv', fields);
    writeCsv('fields_summary.csv', fieldSummary);
    writeCsv('fields_category_summary.csv', categorySummary);
    writeCsv('fields_records.csv', records);

    console.log('\nFIELD SUMMARY');

    console.table(
        fieldSummary.map(row => ({
            Field: row.scope,
            Total: row.total,
            Correct: row.correct,
            Incorrect: row.incorrect,
            Accuracy: row.accuracy,
            Precision: row.precision,
            Recall: row.recall,
            F1: row.f1,
            NullRate: row.nullPreservationRate
        }))
    );

    console.log('\nCATEGORY SUMMARY');

    console.table(
        categorySummary.map(row => ({
            Category: row.scope,
            Total: row.total,
            Correct: row.correct,
            Incorrect: row.incorrect,
            Accuracy: row.accuracy
        }))
    );

    console.log('TOTAL SAMPLES:', samples.length);
    console.log('EVALUATED FIELDS:', fields.length);
    console.log('EXACT RECORDS:', exactRecords);
    console.log('EXACT RECORD RATE:', report.exactRecordRate);
    console.log('FAILED FIELDS:', failures.length);
    console.log('FAILED RECORDS:', recordFailures.length);
    console.log('SAFETY FAILURE RECORDS:', safetyFailures.length);
    console.log('RAW PRESERVATION:', report.rawTextPreservationRate);
    console.log('REVIEW COVERAGE:', report.recordReviewCoverage);
    console.log('RESULT DIRECTORY:', output);

    if (failures.length > 0 || recordFailures.length > 0) {
        console.warn(
            'BENCHMARK COMPLETED WITH MISMATCHES'
        );

        process.exitCode = 1;
    } else {
        console.log('STRUCTURED FIELD BENCHMARK PASS');
    }
}

try {
    main();
} catch (error) {
    console.error('BENCHMARK FAILED:', error);
    process.exitCode = 1;
}
