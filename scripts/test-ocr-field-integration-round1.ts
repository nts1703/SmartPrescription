
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    candidateLines,
    buildOcrFieldEvidence
} from '../src/lib/backend/ocr';

import {
    parseOcrFields
} from '../src/lib/backend/ocr-field-parser';

test('INT-R01 | Preserve single-line evidence', () => {
    const rows = candidateLines('1. Synthetic A');

    const evidence = buildOcrFieldEvidence(rows[0]);

    assert.equal(evidence, rows[0].raw);
});

test('INT-R02 | Include continuation evidence', () => {
    const input = [
        '1. Synthetic A',
        'Thông tin bổ sung A'
    ].join('\n');

    const rows = candidateLines(input);

    assert.equal(
        buildOcrFieldEvidence(rows[0]),
        input
    );
});

test('INT-R03 | Preserve continuation order', () => {
    const input = [
        '1. Synthetic A',
        'Thông tin bổ sung A',
        'Thông tin bổ sung B'
    ].join('\n');

    const rows = candidateLines(input);

    assert.equal(
        buildOcrFieldEvidence(rows[0]),
        input
    );
});

test('INT-R04 | Preserve original whitespace', () => {
    const input = [
        '  1. Synthetic A  ',
        '  Thông tin bổ sung A  '
    ].join('\n');

    const rows = candidateLines(input);

    assert.equal(
        buildOcrFieldEvidence(rows[0]),
        input
    );
});

test('INT-R05 | Isolate adjacent records', () => {
    const rows = candidateLines([
        '1. Synthetic A',
        'Thông tin bổ sung A',
        '2. Synthetic B',
        'Thông tin bổ sung B'
    ].join('\n'));

    assert.equal(rows.length, 2);

    assert.equal(
        buildOcrFieldEvidence(rows[0]),
        '1. Synthetic A\nThông tin bổ sung A'
    );

    assert.equal(
        buildOcrFieldEvidence(rows[1]),
        '2. Synthetic B\nThông tin bổ sung B'
    );
});

test('INT-R06 | Blank line prevents association', () => {
    const rows = candidateLines([
        '1. Synthetic A',
        '',
        'Thông tin bổ sung A'
    ].join('\n'));

    assert.equal(
        buildOcrFieldEvidence(rows[0]),
        '1. Synthetic A'
    );
});

test('INT-R07 | Preserve section boundary', () => {
    const rows = candidateLines([
        '1. Synthetic A',
        'Ghi chú:',
        'Thông tin bổ sung A'
    ].join('\n'));

    assert.equal(
        buildOcrFieldEvidence(rows[0]),
        '1. Synthetic A'
    );
});

test('INT-R08 | Do not mutate source record', () => {
    const rows = candidateLines([
        '1. Synthetic A',
        'Thông tin bổ sung A'
    ].join('\n'));

    const snapshot = JSON.stringify(rows[0]);

    buildOcrFieldEvidence(rows[0]);

    assert.equal(
        JSON.stringify(rows[0]),
        snapshot
    );
});

test('INT-R09 | Preserve parser source evidence', () => {
    const input = [
        '1. Synthetic A',
        'Thông tin bổ sung A'
    ].join('\n');

    const rows = candidateLines(input);

    const fields = parseOcrFields(
        buildOcrFieldEvidence(rows[0])
    );

    assert.equal(fields.rawText, input);
});

test('INT-R10 | Preserve missing values and review', () => {
    const rows = candidateLines([
        '1. Synthetic A',
        'Thông tin bổ sung A'
    ].join('\n'));

    const fields = parseOcrFields(
        buildOcrFieldEvidence(rows[0])
    );

    assert.equal(fields.quantity.value, null);
    assert.equal(fields.strengthText.value, null);
    assert.equal(fields.quantity.confidence, null);
    assert.equal(fields.requiresReview, true);
    assert.equal(fields.quantity.requiresReview, true);
});
