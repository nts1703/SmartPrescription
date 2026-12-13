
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

const root = process.cwd();

const datasetDir = path.join(
    root, 'data', 'evaluation', 'ocr'
);

const resultsDir = path.join(
    root, 'data', 'evaluation', 'results'
);

function readJson(file: string) {
    return JSON.parse(
        fs.readFileSync(file, 'utf8')
            .replace(/^\uFEFF/, '')
    );
}

function normalize(value: string) {
    return value
        .normalize('NFC')
        .toLowerCase()
        .trim()
        .replace(/\s+/g, ' ');
}

function percent(a: number, b: number) {
    return b === 0
        ? 0
        : Number((a / b * 100).toFixed(4));
}

function expectedNames(text: string): string[] {
    return text
        .split(/\r?\n/)
        .map(line =>
            line.match(/^\s*\d+\.\s+(.+?)\s*$/u)
        )
        .filter(match => match !== null)
        .map(match => normalize(match![1]));
}

function compareNames(
    expected: string[],
    predicted: string[]
) {
    const remaining = [...expected];

    let tp = 0;
    let fp = 0;

    for (const name of predicted) {
        const index = remaining.indexOf(name);

        if (index >= 0) {
            tp++;
            remaining.splice(index, 1);
        } else {
            fp++;
        }
    }

    return {
        tp,
        fp,
        fn: remaining.length
    };
}

const latest = fs.readdirSync(
    resultsDir,
    { withFileTypes: true }
)
.filter(entry =>
    entry.isDirectory() &&
    entry.name.startsWith('ocr_v534_')
)
.map(entry => entry.name)
.sort()
.reverse()[0];

if (!latest) {
    throw new Error('Missing V534 benchmark');
}

const source = path.join(
    resultsDir,
    latest,
    'ocr_details.json'
);

const manifest = readJson(
    path.join(datasetDir, 'manifest.json')
);

const details = readJson(source);

if (
    !Array.isArray(manifest) ||
    !Array.isArray(details)
) {
    throw new Error('Invalid benchmark format');
}

const manifestMap = new Map(
    manifest.map((entry: any) => [
        String(entry.id),
        entry
    ])
);

const rows: any[] = [];

for (const entry of details) {

    if (entry.status !== 'OK') {
        continue;
    }

    const sample: any = manifestMap.get(
        String(entry.id)
    );

    if (!sample?.groundTruth) {
        throw new Error(
            `Missing ground truth: ${entry.id}`
        );
    }

    const gtPath = path.join(
        datasetDir,
        sample.groundTruth
    );

    const groundTruth = fs.readFileSync(
        gtPath, 'utf8'
    );

    const expected = expectedNames(groundTruth);

    if (expected.length === 0) {
        throw new Error(
            `No reference names: ${entry.id}`
        );
    }

    const prediction =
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

    const parsed = lines.map(line =>
        parseOcrFields(line.raw)
    );

    const elapsed = performance.now() - started;

    const scores = compareNames(
        expected,
        predicted
    );

    rows.push({
        id: entry.id,
        method: entry.method,
        condition: entry.condition,

        emptyPrediction:
            prediction.trim().length === 0,

        expectedRows: expected.length,
        predictedRows: predicted.length,

        ...scores,

        reviewRows: parsed.filter(
            item => item.requiresReview === true
        ).length,

        exactDocument:
            scores.fp === 0 && scores.fn === 0,

        processingMs:
            Number(elapsed.toFixed(4))
    });
}

function summarize(
    method: string,
    condition: string,
    items: any[]
) {
    const sum = (key: string) =>
        items.reduce(
            (total, row) =>
                total + Number(row[key] ?? 0),
            0
        );

    const tp = sum('tp');
    const fp = sum('fp');
    const fn = sum('fn');

    return {
        method,
        condition,

        samples: items.length,

        emptyPredictions: items.filter(
            row => row.emptyPrediction
        ).length,

        expectedRows: sum('expectedRows'),
        predictedRows: sum('predictedRows'),

        tp,
        fp,
        fn,

        precision: percent(tp, tp + fp),
        recall: percent(tp, tp + fn),

        f1: percent(
            2 * tp,
            2 * tp + fp + fn
        ),

        exactDocumentRate: percent(
            items.filter(
                row => row.exactDocument
            ).length,
            items.length
        ),

        reviewCoverage:
            sum('predictedRows') === 0
                ? null
                : percent(
                    sum('reviewRows'),
                    sum('predictedRows')
                ),

        averageParserMs:
            items.length === 0
                ? 0
                : Number(
                    (
                        sum('processingMs') /
                        items.length
                    ).toFixed(4)
                )
    };
}

const summary: any[] = [];

const methods = [
    ...new Set(rows.map(row => row.method))
];

for (const method of methods) {

    const items = rows.filter(
        row => row.method === method
    );

    summary.push(
        summarize(method, 'ALL', items)
    );

    const conditions = [
        ...new Set(
            items.map(row => row.condition)
        )
    ];

    for (const condition of conditions) {
        summary.push(
            summarize(
                method,
                condition,
                items.filter(
                    row => row.condition === condition
                )
            )
        );
    }
}

function toCsv(items: any[]) {

    if (items.length === 0) return '';

    const headers = Object.keys(items[0]);

    const escape = (value: unknown) =>
        '"' +
        String(value ?? '')
            .replace(/"/g, '""') +
        '"';

    return [
        headers.join(','),
        ...items.map(row =>
            headers.map(key =>
                escape(row[key])
            ).join(',')
        )
    ].join('\n');
}

const output = path.join(
    resultsDir,
    'ocr_parser_v545_' +
    new Date().toISOString()
        .replace(/[:.]/g, '-')
);

fs.mkdirSync(output, { recursive: true });

fs.writeFileSync(
    path.join(output, 'parser_details.json'),
    JSON.stringify(rows, null, 2)
);

fs.writeFileSync(
    path.join(output, 'parser_summary.json'),
    JSON.stringify({
        version: 'V545',
        sourceBenchmark: latest,
        datasetImages: manifest.length,
        sourceRuns: details.length,
        evaluatedRuns: rows.length,
        skippedRuns: details.length - rows.length,
        summary
    }, null, 2)
);

fs.writeFileSync(
    path.join(output, 'parser_details.csv'),
    toCsv(rows)
);

fs.writeFileSync(
    path.join(output, 'parser_summary.csv'),
    toCsv(summary)
);

console.table(
    summary.filter(
        row => row.condition === 'ALL'
    )
);

console.log('\nDataset images:', manifest.length);
console.log('Evaluated runs:', rows.length);
console.log('RESULT DIRECTORY:', output);
console.log('OCR PARSER BENCHMARK COMPLETED');
