
import test from 'node:test';
import assert from 'node:assert/strict';

import {
    candidateLines,
    extractObservedDrugName,
    resolveObservedSearchName
} from '../src/lib/backend/ocr';

// ==========================================
// GROUP 1: REPEATED NORMALIZATION
// ==========================================

test('PAR-R31 | Preserve numeric name after numbering', () => {
    const rows = candidateLines('1. 3 Synthetic A');

    assert.equal(rows.length, 1);
    assert.equal(rows[0].clean, '3 Synthetic A');
});


test('PAR-R32 | Preserve numeric name in pipeline', () => {
    const rows = candidateLines('1. 3 Synthetic A');

    assert.equal(
        extractObservedDrugName(rows[0].clean, 'CLEAN'),
        '3 Synthetic A'
    );
});



test('PAR-R33 | Preserve numeric search prefix', () => {
    const rows = candidateLines('1. 3 Synthetic A');

    assert.equal(
        resolveObservedSearchName(
            rows[0].clean,
            '3 synthetic a',
            'CLEAN'
        ),
        '3 Synthetic A'
    );
});


test('PAR-R34 | Normalize ordinary name consistently', () => {
    const rows = candidateLines('1. ..Synthetic A');

    assert.equal(
        extractObservedDrugName(rows[0].clean),
        'Synthetic A'
    );
});

test('PAR-R35 | Preserve internal punctuation', () => {
    assert.equal(
        extractObservedDrugName('Synthetic-A.B'),
        'Synthetic-A.B'
    );
});

// ==========================================
// GROUP 2: NUMERIC PRESERVATION
// ==========================================

test('PAR-R36 | Preserve decimal dot in name', () => {
    assert.equal(
        extractObservedDrugName('Synthetic 2.5'),
        'Synthetic 2.5'
    );
});

test('PAR-R37 | Preserve decimal comma in name', () => {
    assert.equal(
        extractObservedDrugName('Synthetic 0,25'),
        'Synthetic 0,25'
    );
});

test('PAR-R38 | Preserve embedded digits', () => {
    assert.equal(
        extractObservedDrugName('Synthetic B12'),
        'Synthetic B12'
    );
});

test('PAR-R39 | Preserve compact numeric prefix', () => {
    assert.equal(
        extractObservedDrugName('3Synthetic A'),
        '3Synthetic A'
    );
});

test('PAR-R40 | Preserve leading decimal', () => {
    assert.equal(
        extractObservedDrugName('0.5 Synthetic A'),
        '0.5 Synthetic A'
    );
});

// ==========================================
// GROUP 3: RAW TEXT PRESERVATION
// ==========================================

test('PAR-R41 | Preserve leading whitespace', () => {
    const raw = '   1. Synthetic A';

    assert.equal(candidateLines(raw)[0].raw, raw);
});

test('PAR-R42 | Preserve trailing whitespace', () => {
    const raw = '1. Synthetic A   ';

    assert.equal(candidateLines(raw)[0].raw, raw);
});

test('PAR-R43 | Preserve original punctuation', () => {
    const raw = '1. „ ..Synthetic A';

    const rows = candidateLines(raw);

    assert.equal(rows[0].raw, raw);
    assert.equal(rows[0].clean, 'Synthetic A');
});

test('PAR-R44 | Preserve continuation whitespace', () => {
    const rows = candidateLines(
        '1. Synthetic A\n  Thông tin bổ sung A  '
    );

    assert.deepEqual(
        rows[0].continuationLines,
        ['  Thông tin bổ sung A  ']
    );
});

// ==========================================
// GROUP 4: INPUT LIMITS
// ==========================================

test('PAR-R45 | Maximum 50 candidates', () => {
    const text = Array.from(
        { length: 60 },
        (_, i) => `${i + 1}. Synthetic A`
    ).join('\n');

    assert.equal(candidateLines(text).length, 50);
});

test('PAR-R46 | Accept clean text of 500 characters', () => {
    const rows = candidateLines(
        '1. ' + 'A'.repeat(500)
    );

    assert.equal(rows.length, 1);
    assert.equal(rows[0].clean.length, 500);
});

test('PAR-R47 | Reject clean text above 500 characters', () => {
    assert.equal(
        candidateLines(
            '1. ' + 'A'.repeat(501)
        ).length,
        0
    );
});

test('PAR-R48 | Preserve observed name limit', () => {
    assert.equal(
        extractObservedDrugName('A'.repeat(350)).length,
        300
    );
});

// ==========================================
// GROUP 5: MULTILINE BOUNDARIES
// ==========================================

test('PAR-R49 | Blank line stops continuation', () => {
    const rows = candidateLines([
        '1. Synthetic A',
        '',
        'Thông tin bổ sung A'
    ].join('\n'));

    assert.equal(rows[0].continuationLines.length, 0);
});

test('PAR-R50 | Metadata stops continuation', () => {
    const rows = candidateLines([
        '1. Synthetic A',
        '25 tuổi',
        'Thông tin bổ sung A'
    ].join('\n'));

    assert.equal(rows.length, 1);
    assert.equal(rows[0].continuationLines.length, 0);
});

test('PAR-R51 | Numbered section stops continuation', () => {
    const rows = candidateLines([
        '1. Synthetic A',
        '2. Ghi chú:',
        'Thông tin bổ sung chung'
    ].join('\n'));

    assert.equal(rows.length, 1);
    assert.equal(rows[0].continuationLines.length, 0);
});

test('PAR-R52 | Unknown text stops continuation', () => {
    const rows = candidateLines([
        '1. Synthetic A',
        'Unknown OCR noise',
        'Thông tin bổ sung A'
    ].join('\n'));

    assert.equal(rows[0].continuationLines.length, 0);
});

test('PAR-R53 | Separate continuation by row', () => {
    const rows = candidateLines([
        '1. Synthetic A',
        'Thông tin bổ sung A',
        '2. Synthetic B',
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

test('PAR-R54 | Continuation requires review', () => {
    const rows = candidateLines([
        '1. Synthetic A',
        'Thông tin bổ sung A'
    ].join('\n'));

    assert.equal(
        rows[0].continuationRequiresReview,
        true
    );
});

// ==========================================
// GROUP 6: DUPLICATE ROWS
// ==========================================

test('PAR-R55 | Preserve duplicate observed rows', () => {
    const rows = candidateLines([
        '1. Synthetic A',
        '2. Synthetic A'
    ].join('\n'));

    assert.equal(rows.length, 2);
});

test('PAR-R56 | Duplicate rows retain line numbers', () => {
    const rows = candidateLines([
        '1. Synthetic A',
        '2. Synthetic A'
    ].join('\n'));

    assert.deepEqual(
        rows.map(row => row.lineNumber),
        [1, 2]
    );
});

test('PAR-R57 | Duplicate numbering is not merged', () => {
    const rows = candidateLines([
        '1. Synthetic A',
        '1. Synthetic B'
    ].join('\n'));

    assert.equal(rows.length, 2);

    assert.deepEqual(
        rows.map(row => row.clean),
        ['Synthetic A', 'Synthetic B']
    );
});

// ==========================================
// GROUP 7: UNICODE
// ==========================================

test('PAR-R58 | Normalize decomposed Unicode', () => {
    const input = 'Tổng hợp A'.normalize('NFD');

    assert.equal(
        extractObservedDrugName(input),
        'Tổng hợp A'
    );
});

test('PAR-R59 | Remove Unicode quotation noise', () => {
    assert.equal(
        extractObservedDrugName('\u201E Synthetic A'),
        'Synthetic A'
    );
});

test('PAR-R60 | Remove Unicode ellipsis', () => {
    assert.equal(
        extractObservedDrugName('\u2026Synthetic A'),
        'Synthetic A'
    );
});

// ==========================================
// V551.2 - RAW/CLEAN INPUT CONTRACT
// ==========================================

test('PAR-R61 | RAW removes numbering', () => {
    assert.equal(
        extractObservedDrugName('1. Synthetic A', 'RAW'),
        'Synthetic A'
    );
});

test('PAR-R62 | CLEAN preserves leading number', () => {
    assert.equal(
        extractObservedDrugName('3 Synthetic A', 'CLEAN'),
        '3 Synthetic A'
    );
});

test('PAR-R63 | CLEAN preserves leading decimal', () => {
    assert.equal(
        extractObservedDrugName('0.5 Synthetic A', 'CLEAN'),
        '0.5 Synthetic A'
    );
});

test('PAR-R64 | RAW removes leading OCR noise', () => {
    assert.equal(
        extractObservedDrugName('..Synthetic A', 'RAW'),
        'Synthetic A'
    );
});

test('PAR-R65 | CLEAN normalizes whitespace', () => {
    assert.equal(
        extractObservedDrugName('  3 Synthetic A  ', 'CLEAN'),
        '3 Synthetic A'
    );
});

test('PAR-R66 | CLEAN search without matched prefix', () => {
    assert.equal(
        resolveObservedSearchName(
            '3 Synthetic A',
            null,
            'CLEAN'
        ),
        '3 Synthetic A'
    );
});

test('PAR-R67 | CLEAN search with unrelated prefix', () => {
    assert.equal(
        resolveObservedSearchName(
            '3 Synthetic A',
            'synthetic b',
            'CLEAN'
        ),
        '3 Synthetic A'
    );
});

test('PAR-R68 | RAW search removes numbering once', () => {
    assert.equal(
        resolveObservedSearchName(
            '1. 3 Synthetic A',
            '3 synthetic a',
            'RAW'
        ),
        '3 Synthetic A'
    );
});

test('PAR-R69 | RAW search without matched prefix', () => {
    assert.equal(
        resolveObservedSearchName(
            '1. 3 Synthetic A',
            null,
            'RAW'
        ),
        '3 Synthetic A'
    );
});

test('PAR-R70 | CLEAN processing is idempotent', () => {
    const first = extractObservedDrugName(
        '3 Synthetic A',
        'CLEAN'
    );

    const second = extractObservedDrugName(
        first,
        'CLEAN'
    );

    assert.equal(first, second);
    assert.equal(second, '3 Synthetic A');
});
