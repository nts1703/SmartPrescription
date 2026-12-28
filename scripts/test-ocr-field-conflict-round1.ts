
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    parseOcrFields
} from '../src/lib/backend/ocr-field-parser';

test('CON-R01 | Conflicting quantity values', () => {
    const fields = parseOcrFields(
        'Synthetic A\nSL: 10 viên\nSL: 20 viên'
    );

    assert.equal(fields.quantity.value, null);
    assert.equal(fields.quantityUnit.value, null);
});

test('CON-R02 | Conflicting strength values', () => {
    const fields = parseOcrFields(
        'Synthetic A 100 mg\n200 mg'
    );

    assert.equal(fields.strengthText.value, null);
});

test('CON-R03 | Conflicting duration values', () => {
    const fields = parseOcrFields(
        'Synthetic A\nTrong 3 ngày\nTrong 5 ngày'
    );

    assert.equal(fields.durationDays.value, null);
});

test('CON-R04 | Conflicting frequency values', () => {
    const fields = parseOcrFields(
        'Synthetic A\n2 lần/ngày\n3 lần/ngày'
    );

    assert.equal(fields.frequencyPerDay.value, null);
});

test('CON-R05 | Reject unit for zero intake', () => {
    const fields = parseOcrFields(
        'Synthetic A\nMỗi lần: 0 viên'
    );

    assert.equal(fields.dosePerIntake.value, null);
    assert.equal(fields.doseUnit.value, null);
});

test('CON-R06 | Reject unit for invalid quantity', () => {
    const fields = parseOcrFields(
        'Synthetic A\nSL: 0 viên'
    );

    assert.equal(fields.quantity.value, null);
    assert.equal(fields.quantityUnit.value, null);
});

test('CON-R07 | Preserve conflicting source evidence', () => {
    const input =
        'Synthetic A\nSL: 10 viên\nSL: 20 viên';

    const fields = parseOcrFields(input);

    assert.equal(fields.rawText, input);
    assert.equal(fields.quantity.value, null);
});

test('CON-R08 | Do not fabricate missing values', () => {
    const fields = parseOcrFields(
        'Synthetic A\nThông tin bổ sung'
    );

    assert.equal(fields.quantity.value, null);
    assert.equal(fields.dosePerIntake.value, null);
    assert.equal(fields.frequencyPerDay.value, null);
    assert.equal(fields.durationDays.value, null);
});

test('CON-R09 | Do not combine incomplete lines', () => {
    const fields = parseOcrFields(
        'Synthetic A\nSL:\n10 viên'
    );

    assert.equal(fields.quantity.value, null);
});

test('CON-R10 | Conflicting evidence requires review', () => {
    const fields = parseOcrFields(
        'Synthetic A\nSL: 10 viên\nSL: 20 viên'
    );

    assert.equal(fields.requiresReview, true);
    assert.equal(fields.quantity.requiresReview, true);
    assert.equal(fields.quantity.confidence, null);
});
