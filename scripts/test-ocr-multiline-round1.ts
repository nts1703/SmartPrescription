
import test from 'node:test';
import assert from 'node:assert/strict';

import {
    candidateLines,
    extractObservedDrugName
} from '../src/lib/backend/ocr';

import {
    parseOcrFields
} from '../src/lib/backend/ocr-field-parser';

// ==========================================
// GROUP 1: MULTILINE ASSOCIATION
// ==========================================

test('MUL-R01 | Associate continuation with first row', () => {
    const rows = candidateLines([
        '1. Synthetic Alpha',
        'Thông tin bổ sung A'
    ].join('\n'));

    assert.equal(rows.length, 1);

    assert.deepEqual(
        rows[0].continuationLines,
        ['Thông tin bổ sung A']
    );
});

test('MUL-R02 | Preserve multiple continuation lines', () => {
    const rows = candidateLines([
        '1. Synthetic Alpha',
        'Thông tin bổ sung A',
        'Thông tin bổ sung B'
    ].join('\n'));

    assert.equal(rows.length, 1);
    assert.equal(rows[0].continuationLines.length, 2);
});

test('MUL-R03 | Separate adjacent records', () => {
    const rows = candidateLines([
        '1. Synthetic Alpha',
        'Thông tin bổ sung A',
        '2. Synthetic Beta',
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

test('MUL-R04 | Ignore orphan continuation', () => {
    const rows = candidateLines([
        'Thông tin bổ sung A',
        '1. Synthetic Alpha'
    ].join('\n'));

    assert.equal(rows.length, 1);
    assert.equal(rows[0].continuationLines.length, 0);
});

test('MUL-R05 | Blank line breaks association', () => {
    const rows = candidateLines([
        '1. Synthetic Alpha',
        '',
        'Thông tin bổ sung A'
    ].join('\n'));

    assert.equal(rows[0].continuationLines.length, 0);
});

test('MUL-R06 | Section breaks association', () => {
    const rows = candidateLines([
        '1. Synthetic Alpha',
        'Ghi chú:',
        'Thông tin bổ sung A'
    ].join('\n'));

    assert.equal(rows[0].continuationLines.length, 0);
});

// ==========================================
// GROUP 2: SOURCE EVIDENCE
// ==========================================

test('MUL-R07 | Preserve continuation whitespace', () => {
    const evidence = '  Thông tin bổ sung A  ';

    const rows = candidateLines([
        '1. Synthetic Alpha',
        evidence
    ].join('\n'));

    assert.equal(
        rows[0].continuationLines[0],
        evidence
    );
});

test('MUL-R08 | Preserve physical line number', () => {
    const rows = candidateLines([
        '',
        '1. Synthetic Alpha',
        'Thông tin bổ sung A',
        '2. Synthetic Beta'
    ].join('\n'));

    assert.deepEqual(
        rows.map(row => row.lineNumber),
        [2, 4]
    );
});

test('MUL-R09 | Preserve long continuation evidence', () => {
    const evidence =
        'Thông tin bổ sung ' + 'A'.repeat(510);

    const rows = candidateLines([
        '1. Synthetic Alpha',
        evidence
    ].join('\n'));

    assert.equal(
        rows[0].continuationLines[0],
        evidence
    );
});

test('MUL-R10 | Preserve full raw source line', () => {
    const raw = '1. ' + 'A'.repeat(500);

    const rows = candidateLines(raw);

    assert.equal(rows.length, 1);
    assert.equal(rows[0].raw, raw);
});

test('MUL-R11 | Preserve decomposed raw Unicode', () => {
    const raw = '1. Tổng hợp A'.normalize('NFD');

    const rows = candidateLines(raw);

    assert.equal(rows[0].raw, raw);
    assert.equal(rows[0].clean, 'Tổng hợp A');
});

test('MUL-R12 | Preserve multiline parser input', () => {
    const raw = [
        'Synthetic Alpha',
        'Thông tin bổ sung A'
    ].join('\n');

    const fields = parseOcrFields(raw);

    assert.equal(fields.rawText, raw);
});

// ==========================================
// GROUP 3: RECORD INTEGRITY
// ==========================================

test('MUL-R13 | Preserve duplicate records', () => {
    const rows = candidateLines([
        '1. Synthetic Alpha',
        '2. Synthetic Alpha'
    ].join('\n'));

    assert.equal(rows.length, 2);
});

test('MUL-R14 | Preserve independent continuation arrays', () => {
    const rows = candidateLines([
        '1. Synthetic Alpha',
        'Thông tin bổ sung A',
        '2. Synthetic Beta'
    ].join('\n'));

    assert.notEqual(
        rows[0].continuationLines,
        rows[1].continuationLines
    );

    assert.equal(rows[1].continuationLines.length, 0);
});

test('MUL-R15 | Preserve numeric observed name', () => {
    const rows = candidateLines([
        '1. 3 Synthetic Alpha',
        'Thông tin bổ sung A'
    ].join('\n'));

    assert.equal(
        extractObservedDrugName(
            rows[0].clean,
            'CLEAN'
        ),
        '3 Synthetic Alpha'
    );
});

test('MUL-R16 | Metadata prevents cross association', () => {
    const rows = candidateLines([
        '1. Synthetic Alpha',
        '25 tuổi',
        'Thông tin bổ sung A'
    ].join('\n'));

    assert.equal(rows.length, 1);
    assert.equal(rows[0].continuationLines.length, 0);
});

// ==========================================
// GROUP 4: MANUAL REVIEW AND MISSING DATA
// ==========================================

test('MUL-R17 | Continuation requires review', () => {
    const rows = candidateLines([
        '1. Synthetic Alpha',
        'Thông tin bổ sung A'
    ].join('\n'));

    assert.equal(
        rows[0].continuationRequiresReview,
        true
    );
});

test('MUL-R18 | Missing values remain null', () => {
    const fields = parseOcrFields([
        'Synthetic Alpha',
        'Thông tin bổ sung A'
    ].join('\n'));

    assert.equal(fields.quantity.value, null);
    assert.equal(fields.strengthText.value, null);
    assert.equal(fields.frequencyPerDay.value, null);
    assert.equal(fields.durationDays.value, null);
});

test('MUL-R19 | Never fabricate field confidence', () => {
    const fields = parseOcrFields('Synthetic Alpha');

    assert.equal(fields.quantity.confidence, null);
    assert.equal(fields.strengthText.confidence, null);
    assert.equal(fields.usageText.confidence, null);
});

test('MUL-R20 | Preserve manual review requirement', () => {
    const fields = parseOcrFields([
        'Synthetic Alpha',
        'Thông tin bổ sung A'
    ].join('\n'));

    assert.equal(fields.requiresReview, true);
    assert.equal(fields.quantity.requiresReview, true);
    assert.equal(fields.usageText.requiresReview, true);
});
