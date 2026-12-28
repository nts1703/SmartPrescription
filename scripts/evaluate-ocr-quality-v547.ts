
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

import {
    inspectImage,
    formatImageQualityReasons
} from '../src/lib/backend/image-quality';

// =====================================================
// V5.4.7.4 - IMAGE QUALITY GATE BENCHMARK
// Synthetic dataset only
// =====================================================

const VERSION = 'V547';

const CONDITIONS = [
    'clear',
    'rotated',
    'blurred',
    'dark',
    'low_resolution'
] as const;

const datasetDir = path.resolve(
    'data/evaluation/ocr'
);

const resultsDir = path.resolve(
    'data/evaluation/results'
);

type ManifestEntry = {
    id: string;
    originalSample: string;
    condition: string;
    image: string;
    groundTruth: string;
    expectedDrugNames: string[];
    synthetic: boolean;
};

type QualityRow = {
    id: string;
    originalSample: string;
    condition: string;
    expectedAccepted: boolean;
    accepted: boolean;
    status: 'ACCEPTED' | 'REJECTED';
    matchesExpectation: boolean;
    reasons: string[];
    message: string;
    width: number | null;
    height: number | null;
    mean: number | null;
    standardDeviation: number | null;
    processingMs: number;
};

function readJson(file: string): unknown {
    return JSON.parse(
        fs.readFileSync(file, 'utf8')
            .replace(/^\uFEFF/, '')
    );
}

function round(value: number, digits = 4) {
    return Number(value.toFixed(digits));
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
    if (values.length === 0) return null;

    return round(
        values.reduce((sum, value) => sum + value, 0)
        / values.length
    );
}

function percentile(
    values: number[],
    p: number
): number | null {

    if (values.length === 0) return null;

    const sorted = [...values].sort((a, b) => a - b);

    const index = Math.max(
        0,
        Math.ceil(p * sorted.length) - 1
    );

    return round(sorted[index]);
}

function validateManifest(
    input: unknown
): ManifestEntry[] {

    if (!Array.isArray(input)) {
        throw new Error('Manifest must be an array');
    }

    if (input.length !== 50) {
        throw new Error(
            `Expected 50 images, received ${input.length}`
        );
    }

    const ids = new Set<string>();
    const sampleGroups = new Map<string, Set<string>>();

    for (const entry of input) {

        if (
            !entry ||
            typeof entry.id !== 'string' ||
            typeof entry.originalSample !== 'string' ||
            typeof entry.image !== 'string' ||
            typeof entry.groundTruth !== 'string' ||
            entry.synthetic !== true
        ) {
            throw new Error(
                'Invalid or non-synthetic manifest entry'
            );
        }

        if (!CONDITIONS.includes(entry.condition)) {
            throw new Error(
                `Invalid condition: ${entry.id}`
            );
        }

        if (
            entry.id !==
            `${entry.condition}_${entry.originalSample}`
        ) {
            throw new Error(
                `Invalid sample ID: ${entry.id}`
            );
        }

        if (ids.has(entry.id)) {
            throw new Error(
                `Duplicate ID: ${entry.id}`
            );
        }

        ids.add(entry.id);

        if (
            !Array.isArray(entry.expectedDrugNames) ||
            entry.expectedDrugNames.length !== 3 ||
            !entry.expectedDrugNames.every(
                (name: unknown) =>
                    typeof name === 'string' &&
                    name.trim().length > 0
            )
        ) {
            throw new Error(
                `Invalid reference labels: ${entry.id}`
            );
        }

        if (!sampleGroups.has(entry.originalSample)) {
            sampleGroups.set(
                entry.originalSample,
                new Set<string>()
            );
        }

        sampleGroups.get(entry.originalSample)!
            .add(entry.condition);

        const imagePath = path.resolve(
            datasetDir,
            entry.image
        );

        const gtPath = path.resolve(
            datasetDir,
            entry.groundTruth
        );

        for (const file of [imagePath, gtPath]) {

            const relative = path.relative(
                datasetDir,
                file
            );

            if (
                relative === '..' ||
                relative.startsWith('..' + path.sep) ||
                path.isAbsolute(relative)
            ) {
                throw new Error(
                    `Path outside dataset: ${entry.id}`
                );
            }

            if (
                !fs.existsSync(file) ||
                !fs.statSync(file).isFile()
            ) {
                throw new Error(
                    `Missing dataset file: ${entry.id}`
                );
            }
        }

        const referenceNames = fs.readFileSync(
            gtPath,
            'utf8'
        )
            .split(/\r?\n/)
            .map(line =>
                line.match(/^\s*\d+\.\s+(.+?)\s*$/)
            )
            .filter(
                (match): match is RegExpMatchArray =>
                    match !== null
            )
            .map(match => match[1].trim());

        if (
            JSON.stringify(referenceNames) !==
            JSON.stringify(entry.expectedDrugNames)
        ) {
            throw new Error(
                `Ground truth mismatch: ${entry.id}`
            );
        }
    }

    if (sampleGroups.size !== 10) {
        throw new Error('Expected 10 original samples');
    }

    for (const [sample, conditions] of sampleGroups) {
        if (conditions.size !== CONDITIONS.length) {
            throw new Error(
                `Incomplete sample group: ${sample}`
            );
        }
    }

    for (const condition of CONDITIONS) {

        const count = input.filter(
            item => item.condition === condition
        ).length;

        if (count !== 10) {
            throw new Error(
                `Invalid image count for ${condition}: ${count}`
            );
        }
    }

    return input as ManifestEntry[];
}

function summarize(
    condition: string,
    rows: QualityRow[]
) {

    const total = rows.length;

    const accepted = rows.filter(
        row => row.accepted
    ).length;

    const rejected = total - accepted;

    const expectedAccepted = rows.filter(
        row => row.expectedAccepted
    ).length;

    const expectedRejected =
        total - expectedAccepted;

    const correctDecisions = rows.filter(
        row => row.matchesExpectation
    ).length;

    const unexpectedAccepted = rows.filter(
        row => row.accepted && !row.expectedAccepted
    ).length;

    const unexpectedRejected = rows.filter(
        row => !row.accepted && row.expectedAccepted
    ).length;

    return {
        condition,
        total,
        accepted,
        rejected,
        expectedAccepted,
        expectedRejected,
        acceptanceRate: percent(accepted, total),
        rejectionRate: percent(rejected, total),
        correctDecisions,
        unexpectedAccepted,
        unexpectedRejected,
        expectationMatchRate:
            percent(correctDecisions, total),
        averageProcessingMs: average(
            rows.map(row => row.processingMs)
        ),
        p95ProcessingMs: percentile(
            rows.map(row => row.processingMs),
            0.95
        )
    };
}

function toCsv<T extends object>(
    items: T[]
): string {

    if (items.length === 0) return '';

    const headers = Object.keys(items[0]);

    function escape(value: unknown): string {

        const text = Array.isArray(value)
            ? value.join(' | ')
            : String(value ?? '');

        return '"' + text.replace(/"/g, '""') + '"';
    }

    return [
        headers.join(','),
        ...items.map(item =>
            headers.map(key =>
                escape(
                    (item as Record<string, unknown>)[key]
                )
            ).join(',')
        )
    ].join('\n');
}

async function main() {

    console.log('====================================');
    console.log('IMAGE QUALITY BENCHMARK V547');
    console.log('====================================');

    const manifest = validateManifest(
        readJson(
            path.join(datasetDir, 'manifest.json')
        )
    );

    console.log('DATASET AUDIT: PASS');
    console.log('TOTAL IMAGES:', manifest.length);

    const rows: QualityRow[] = [];

    const benchmarkStarted = performance.now();

    for (const entry of manifest) {

        const imagePath = path.resolve(
            datasetDir,
            entry.image
        );

        const buffer = fs.readFileSync(imagePath);

        const started = performance.now();

        const result = await inspectImage(buffer);

        const processingMs = round(
            performance.now() - started
        );

        // Expected policy for this synthetic dataset:
        // Low-resolution images must be rejected.
        // Other groups are expected to pass.
        // Actual decisions are never overridden.

        const expectedAccepted =
            entry.condition !== 'low_resolution';

        const row: QualityRow = {
            id: entry.id,
            originalSample: entry.originalSample,
            condition: entry.condition,
            expectedAccepted,
            accepted: result.accepted,
            status: result.accepted
                ? 'ACCEPTED'
                : 'REJECTED',
            matchesExpectation:
                result.accepted === expectedAccepted,
            reasons: [...result.reasons],
            message: result.accepted
                ? ''
                : formatImageQualityReasons(
                    result.reasons
                ),
            width: result.metrics?.width ?? null,
            height: result.metrics?.height ?? null,
            mean: result.metrics?.mean ?? null,
            standardDeviation:
                result.metrics?.standardDeviation ?? null,
            processingMs
        };

        rows.push(row);

        console.log(
            `[${rows.length}/${manifest.length}]`,
            row.id,
            row.status,
            row.reasons.join(', ') || '-',
            `${row.processingMs} ms`
        );
    }

    const summary = [
        summarize('ALL', rows),
        ...CONDITIONS.map(condition =>
            summarize(
                condition,
                rows.filter(
                    row => row.condition === condition
                )
            )
        )
    ];

    const reasonCounts: Record<string, number> = {};

    for (const row of rows) {
        for (const reason of row.reasons) {
            reasonCounts[reason] =
                (reasonCounts[reason] ?? 0) + 1;
        }
    }

    const mismatches = rows.filter(
        row => !row.matchesExpectation
    );

    const timestamp = new Date()
        .toISOString()
        .replace(/[:.]/g, '-');

    const output = path.join(
        resultsDir,
        `ocr_quality_v547_${timestamp}`
    );

    fs.mkdirSync(output, { recursive: true });

    const report = {
        version: VERSION,
        datasetType: 'SYNTHETIC',
        datasetImages: manifest.length,
        originalSamples: 10,
        evaluatedImages: rows.length,
        evaluationFunction: 'inspectImage',
        expectationPolicy: {
            acceptedConditions: [
                'clear',
                'rotated',
                'blurred',
                'dark'
            ],
            rejectedConditions: [
                'low_resolution'
            ]
        },
        totalRuntimeMs: round(
            performance.now() - benchmarkStarted
        ),
        overall: summary[0],
        summary,
        reasonCounts,
        mismatches
    };

    fs.writeFileSync(
        path.join(output, 'quality_details.json'),
        JSON.stringify(rows, null, 2),
        'utf8'
    );

    fs.writeFileSync(
        path.join(output, 'quality_summary.json'),
        JSON.stringify(report, null, 2),
        'utf8'
    );

    fs.writeFileSync(
        path.join(output, 'quality_details.csv'),
        '\uFEFF' + toCsv(rows),
        'utf8'
    );

    fs.writeFileSync(
        path.join(output, 'quality_summary.csv'),
        '\uFEFF' + toCsv(summary),
        'utf8'
    );

    console.log('\nQUALITY SUMMARY');

    console.table(
        summary.map(row => ({
            Condition: row.condition,
            Total: row.total,
            Accepted: row.accepted,
            Rejected: row.rejected,
            MatchRate: row.expectationMatchRate,
            AvgMs: row.averageProcessingMs
        }))
    );

    console.log('\nREJECTION REASONS:');
    console.table(reasonCounts);

    console.log(
        'EVALUATED IMAGES:',
        rows.length
    );

    console.log(
        'EXPECTATION MISMATCHES:',
        mismatches.length
    );

    console.log('RESULT DIRECTORY:', output);

    if (mismatches.length > 0) {

        console.table(
            mismatches.map(row => ({
                ID: row.id,
                ExpectedAccepted: row.expectedAccepted,
                ActualAccepted: row.accepted,
                Reasons: row.reasons.join(', ')
            }))
        );

        console.warn(
            'BENCHMARK COMPLETED WITH EXPECTATION MISMATCHES'
        );

        process.exitCode = 1;

    } else {

        console.log(
            'IMAGE QUALITY BENCHMARK COMPLETED'
        );
    }
}

main().catch(error => {
    console.error('BENCHMARK FAILED:', error);
    process.exitCode = 1;
});
