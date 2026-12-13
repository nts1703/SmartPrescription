
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    candidateLines,
    extractObservedDrugName,
    resolveObservedSearchName,
    parseCandidateOcrFields,
    buildOcrFieldEvidence
} from '../src/lib/backend/ocr';

// Synthetic fixtures reproducing OCR prefix errors.

const fixtures = [
    {
        raw: '1. ..SyntheticAlpha',
        expected: 'SyntheticAlpha'
    },
    {
        raw: '2. „ SyntheticBeta',
        expected: 'SyntheticBeta'
    },
    {
        raw: '3. „ SyntheticGamma',
        expected: 'SyntheticGamma'
    },
    {
        raw: '4. . SyntheticDelta',
        expected: 'SyntheticDelta'
    }
];

for (const [index, fixture] of fixtures.entries()) {

    test(`RX04-R0${index + 1} | Remove leading noise`, () => {

        const rows = candidateLines(fixture.raw);

        assert.equal(rows.length, 1);

        assert.equal(
            extractObservedDrugName(
                rows[0].clean,
                'CLEAN'
            ),
            fixture.expected
        );

        assert.equal(
            rows[0].raw,
            fixture.raw
        );
    });
}

test('RX04-R05 | Preserve all four records', () => {

    const input = fixtures
        .map(item => item.raw)
        .join('\n');

    const rows = candidateLines(input);

    assert.equal(rows.length, 4);

    assert.deepEqual(
        rows.map(row => row.raw),
        fixtures.map(item => item.raw)
    );
});

test('RX04-R06 | Resolve clean search names', () => {

    for (const fixture of fixtures) {

        const rows = candidateLines(fixture.raw);

        assert.equal(
            resolveObservedSearchName(
                rows[0].clean,
                null,
                'CLEAN'
            ),
            fixture.expected
        );
    }
});

test('RX04-R07 | Preserve numeric name prefix', () => {

    const rows = candidateLines(
        '1. 3 SyntheticAlpha'
    );

    assert.equal(
        extractObservedDrugName(
            rows[0].clean,
            'CLEAN'
        ),
        '3 SyntheticAlpha'
    );
});

test('RX04-R08 | Preserve multiline evidence', () => {

    const input = [
        '1. ..SyntheticAlpha',
        'Thông tin bổ sung A'
    ].join('\n');

    const rows = candidateLines(input);

    assert.equal(
        buildOcrFieldEvidence(rows[0]),
        input
    );
});

test('RX04-R09 | Isolate adjacent records', () => {

    const rows = candidateLines([
        '1. ..SyntheticAlpha',
        'Thông tin bổ sung A',
        '2. „ SyntheticBeta',
        'Thông tin bổ sung B'
    ].join('\n'));

    assert.equal(rows.length, 2);

    assert.deepEqual(
        rows[0].continuationLines,
        ['Thông tin bổ sung A']
    );

    assert.deepEqual(
        rows[1].continuationLines,
        ['Thông tin bổ sung B']
    );
});

test('RX04-R10 | Preserve missing fields', () => {

    const rows = candidateLines(
        '1. ..SyntheticAlpha'
    );

    const fields = parseCandidateOcrFields(rows[0]);

    assert.equal(fields.strengthText.value, null);
    assert.equal(fields.quantity.value, null);
    assert.equal(fields.quantityUnit.value, null);
    assert.equal(fields.dosePerIntake.value, null);
    assert.equal(fields.doseUnit.value, null);
    assert.equal(fields.frequencyPerDay.value, null);
    assert.equal(fields.durationDays.value, null);
});

test('RX04-R11 | Never fabricate confidence', () => {

    const rows = candidateLines(
        '1. ..SyntheticAlpha'
    );

    const fields = parseCandidateOcrFields(rows[0]);

    assert.equal(fields.strengthText.confidence, null);
    assert.equal(fields.quantity.confidence, null);
    assert.equal(fields.doseUnit.confidence, null);
});

test('RX04-R12 | Require manual review', () => {

    const rows = candidateLines(
        '1. ..SyntheticAlpha'
    );

    const fields = parseCandidateOcrFields(rows[0]);

    assert.equal(fields.requiresReview, true);
    assert.equal(fields.quantity.requiresReview, true);
    assert.equal(fields.strengthText.requiresReview, true);
});
