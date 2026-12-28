
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    candidateLines,
    parseCandidateOcrFields
} from '../src/lib/backend/ocr';

test('PIPE-R01 | Preserve single-line evidence', () => {
    const rows = candidateLines('1. Synthetic A');

    const fields = parseCandidateOcrFields(rows[0]);

    assert.equal(fields.rawText, rows[0].raw);
});

test('PIPE-R02 | Preserve associated evidence', () => {
    const input = [
        '1. Synthetic A',
        'Thông tin bổ sung A'
    ].join('\n');

    const rows = candidateLines(input);

    const fields = parseCandidateOcrFields(rows[0]);

    assert.equal(fields.rawText, input);
});

test('PIPE-R03 | Isolate adjacent records', () => {
    const rows = candidateLines([
        '1. Synthetic A',
        'Thông tin bổ sung A',
        '2. Synthetic B',
        'Thông tin bổ sung B'
    ].join('\n'));

    assert.equal(rows.length, 2);

    const first = parseCandidateOcrFields(rows[0]);
    const second = parseCandidateOcrFields(rows[1]);

    assert.equal(
        first.rawText,
        '1. Synthetic A\nThông tin bổ sung A'
    );

    assert.equal(
        second.rawText,
        '2. Synthetic B\nThông tin bổ sung B'
    );
});

test('PIPE-R04 | Respect blank-line boundary', () => {
    const rows = candidateLines([
        '1. Synthetic A',
        '',
        'Thông tin bổ sung A'
    ].join('\n'));

    const fields = parseCandidateOcrFields(rows[0]);

    assert.equal(fields.rawText, '1. Synthetic A');
});

test('PIPE-R05 | Respect section boundary', () => {
    const rows = candidateLines([
        '1. Synthetic A',
        'Ghi chú:',
        'Thông tin bổ sung A'
    ].join('\n'));

    const fields = parseCandidateOcrFields(rows[0]);

    assert.equal(fields.rawText, '1. Synthetic A');
});

test('PIPE-R06 | Preserve missing values', () => {
    const rows = candidateLines([
        '1. Synthetic A',
        'Thông tin bổ sung A'
    ].join('\n'));

    const fields = parseCandidateOcrFields(rows[0]);

    assert.equal(fields.quantity.value, null);
    assert.equal(fields.strengthText.value, null);
    assert.equal(fields.frequencyPerDay.value, null);
});

test('PIPE-R07 | Never fabricate confidence', () => {
    const rows = candidateLines('1. Synthetic A');

    const fields = parseCandidateOcrFields(rows[0]);

    assert.equal(fields.quantity.confidence, null);
    assert.equal(fields.strengthText.confidence, null);
});

test('PIPE-R08 | Require manual review', () => {
    const rows = candidateLines('1. Synthetic A');

    const fields = parseCandidateOcrFields(rows[0]);

    assert.equal(fields.requiresReview, true);
    assert.equal(fields.quantity.requiresReview, true);
});

test('PIPE-R09 | Preserve source record', () => {
    const rows = candidateLines([
        '1. Synthetic A',
        'Thông tin bổ sung A'
    ].join('\n'));

    const snapshot = JSON.stringify(rows[0]);

    parseCandidateOcrFields(rows[0]);

    assert.equal(JSON.stringify(rows[0]), snapshot);
});

test('PIPE-R10 | Preserve duplicate records', () => {
    const rows = candidateLines([
        '1. Synthetic A',
        '2. Synthetic A'
    ].join('\n'));

    assert.equal(rows.length, 2);

    assert.equal(
        parseCandidateOcrFields(rows[0]).rawText,
        '1. Synthetic A'
    );

    assert.equal(
        parseCandidateOcrFields(rows[1]).rawText,
        '2. Synthetic A'
    );
});

test('PIPE-R11 | Preserve conflicting evidence', () => {
    const input = {
        raw: '1. Synthetic A',
        continuationLines: [
            'SL: 10 vien',
            'SL: 20 vien'
        ]
    };

    const fields = parseCandidateOcrFields(input);

    assert.equal(fields.quantity.value, null);
    assert.equal(fields.quantityUnit.value, null);
    assert.equal(fields.requiresReview, true);
});

test('PIPE-R12 | Do not combine incomplete lines', () => {
    const input = {
        raw: '1. Synthetic A',
        continuationLines: [
            'SL:',
            '10 viên'
        ]
    };

    const fields = parseCandidateOcrFields(input);

    assert.equal(fields.quantity.value, null);
    assert.equal(fields.quantityUnit.value, null);
});

test('PIPE-R13 | Preserve original Unicode evidence', () => {
    const input = {
        raw: '1. Synthetic A',
        continuationLines: [
            '  Thông tin bổ sung A  '
        ]
    };

    const fields = parseCandidateOcrFields(input);

    assert.equal(
        fields.rawText,
        '1. Synthetic A\n  Thông tin bổ sung A  '
    );
});

test('PIPE-R14 | Empty continuation evidence', () => {
    const fields = parseCandidateOcrFields({
        raw: '1. Synthetic A',
        continuationLines: []
    });

    assert.equal(fields.rawText, '1. Synthetic A');
    assert.equal(fields.requiresReview, true);
});

test('PIPE-R15 | Preserve all review flags', () => {
    const fields = parseCandidateOcrFields({
        raw: '1. Synthetic A',
        continuationLines: [
            'Thông tin bổ sung A'
        ]
    });

    assert.equal(fields.requiresReview, true);
    assert.equal(fields.strengthText.requiresReview, true);
    assert.equal(fields.quantity.requiresReview, true);
    assert.equal(fields.doseUnit.requiresReview, true);
    assert.equal(fields.usageText.requiresReview, true);
});
