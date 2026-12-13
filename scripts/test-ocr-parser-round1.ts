
import test from 'node:test';
import assert from 'node:assert/strict';

import {
    candidateLines,
    extractObservedDrugName,
    resolveObservedSearchName
} from '../src/lib/backend/ocr';

// ==========================================
// GROUP 1: LEADING NOISE
// ==========================================

const noiseCases = [
    ['..Synthetic A', 'Synthetic A'],
    ['„ Synthetic A', 'Synthetic A'],
    ['. Synthetic A', 'Synthetic A'],
    ['...Synthetic A', 'Synthetic A'],
    ['• Synthetic A', 'Synthetic A'],
    ['1. ..Synthetic A', 'Synthetic A'],
    ['2) „ Synthetic A', 'Synthetic A'],
    ['3 | . Synthetic A', 'Synthetic A']
];

noiseCases.forEach(([input, expected], index) => {
    test(`PAR-R${index + 1} | Leading noise`, () => {
        assert.equal(
            extractObservedDrugName(input),
            expected
        );
    });
});

// ==========================================
// GROUP 2: NUMBERED PREFIX
// ==========================================

const numberedCases = [
    ['1 Synthetic A', 'Synthetic A'],
    ['1. Synthetic A', 'Synthetic A'],
    ['1.Synthetic A', 'Synthetic A'],
    ['2)Synthetic A', 'Synthetic A'],
    ['03. Synthetic A', 'Synthetic A'],
    ['4|Synthetic A', 'Synthetic A']
];

numberedCases.forEach(([input, expected], index) => {
    test(`PAR-R${index + 9} | Numbered prefix`, () => {
        const rows = candidateLines(input);

        assert.equal(rows.length, 1);
        assert.equal(rows[0].numbered, true);
        assert.equal(rows[0].clean, expected);
    });
});

// ==========================================
// GROUP 3: DECIMAL PRESERVATION
// ==========================================

test('PAR-R15 | Decimal is not numbering', () => {
    assert.equal(
        candidateLines('0.5').length,
        0
    );
});

test('PAR-R16 | Preserve decimal dot', () => {
    assert.equal(
        candidateLines('12.50').length,
        0
    );
});

test('PAR-R17 | Preserve decimal comma', () => {
    assert.equal(
        candidateLines('0,25').length,
        0
    );
});

test('PAR-R18 | Preserve numeric name', () => {
    assert.equal(
        extractObservedDrugName('Synthetic B12'),
        'Synthetic B12'
    );
});

test('PAR-R19 | Preserve decimal in observed text', () => {
    assert.equal(
        extractObservedDrugName('Synthetic 2.5'),
        'Synthetic 2.5'
    );
});

// ==========================================
// GROUP 4: FALSE POSITIVE LINES
// ==========================================

const excludedCases = [
    '25 tuổi',
    '45 kg',
    '160 cm',
    '12 tháng',
    '2 giờ',
    '3 ngày',
    '1. Họ và tên: Synthetic Person',
    '2. Cân nặng: 45 kg'
];

excludedCases.forEach((input, index) => {
    test(`PAR-R${index + 20} | Reject metadata`, () => {
        assert.equal(
            candidateLines(input).length,
            0
        );
    });
});

// ==========================================
// GROUP 5: RAW TEXT PRESERVATION
// ==========================================

test('PAR-R28 | Preserve original whitespace', () => {
    const raw = '  1. Synthetic A  ';
    const rows = candidateLines(raw);

    assert.equal(rows.length, 1);
    assert.equal(rows[0].raw, raw);
    assert.equal(rows[0].clean, 'Synthetic A');
});

test('PAR-R29 | Preserve raw leading noise', () => {
    const raw = '1. ..Synthetic A';
    const rows = candidateLines(raw);

    assert.equal(rows.length, 1);
    assert.equal(rows[0].raw, raw);
    assert.equal(rows[0].clean, 'Synthetic A');
});

test('PAR-R30 | Resolve clean observed prefix', () => {
    assert.equal(
        resolveObservedSearchName(
            '..Synthetic Alpha OCR noise',
            'synthetic alpha'
        ),
        'Synthetic Alpha'
    );
});
