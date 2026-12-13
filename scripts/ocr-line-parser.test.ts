
import test from 'node:test';
import assert from 'node:assert/strict';

import {
    candidateLines,
    extractObservedDrugName,
    resolveObservedSearchName
} from '../src/lib/backend/ocr';

test('UT-LINE-01 | Standard numbering', () => {
    const result = candidateLines('1 Synthetic A');

    assert.equal(result.length, 1);
    assert.equal(result[0].clean, 'Synthetic A');
});

test('UT-LINE-02 | Number with dot', () => {
    const result = candidateLines('2. Synthetic B');

    assert.equal(result.length, 1);
    assert.equal(result[0].clean, 'Synthetic B');
});

test('UT-LINE-03 | Number with parenthesis', () => {
    const result = candidateLines('3) Synthetic C');

    assert.equal(result.length, 1);
    assert.equal(result[0].clean, 'Synthetic C');
});

test('UT-LINE-04 | Table separator', () => {
    const result = candidateLines('2 | Synthetic B');

    assert.equal(result.length, 1);
    assert.equal(result[0].clean, 'Synthetic B');
});

test('UT-LINE-05 | Compact table separator', () => {
    const result = candidateLines('2|Synthetic B');

    assert.equal(result.length, 1);
    assert.equal(result[0].clean, 'Synthetic B');
});

test('UT-LINE-06 | Reject time continuation', () => {
    const result = candidateLines(
        '30 phút, ghi chú'
    );

    assert.equal(result.length, 0);
});

test('UT-LINE-07 | Reject day continuation', () => {
    const result = candidateLines(
        '14 ngày ghi chú'
    );

    assert.equal(result.length, 0);
});

test('UT-LINE-08 | Reject empty input', () => {
    assert.equal(candidateLines('').length, 0);
});

test('UT-LINE-09 | Preserve raw text', () => {
    const raw = '2 | Synthetic B';
    const result = candidateLines(raw);

    assert.equal(result[0].raw, raw);
});

test('UT-LINE-10 | Preserve source line number', () => {
    const result = candidateLines(
        'Header\n1 Synthetic A'
    );

    assert.equal(result[0].lineNumber, 2);
});

test('UT-LINE-11 | Multiple rows with noise', () => {
    const text = [
        '1 Synthetic A',
        '2 | Synthetic B',
        '3 Synthetic C',
        '4 Synthetic D',
        '30 phút, ghi chú'
    ].join('\n');

    const result = candidateLines(text);

    assert.equal(result.length, 4);

    assert.deepEqual(
        result.map(x => x.clean),
        [
            'Synthetic A',
            'Synthetic B',
            'Synthetic C',
            'Synthetic D'
        ]
    );
});

test('UT-NAME-01 | Extract observed name', () => {
    assert.equal(
        extractObservedDrugName('Synthetic A'),
        'Synthetic A'
    );
});

test('UT-NAME-02 | Preserve multiword name', () => {
    assert.equal(
        extractObservedDrugName('Synthetic Alpha Beta'),
        'Synthetic Alpha Beta'
    );
});

test('UT-NAME-03 | Preserve digits in name', () => {
    assert.equal(
        extractObservedDrugName('Synthetic B12'),
        'Synthetic B12'
    );
});

test('UT-NAME-04 | Empty input', () => {
    assert.equal(
        extractObservedDrugName(''),
        ''
    );
});

test('UT-NAME-05 | Trim whitespace', () => {
    assert.equal(
        extractObservedDrugName('  Synthetic A  '),
        'Synthetic A'
    );
});

test('UT-SEARCH-01 | Exact observed prefix', () => {
    assert.equal(
        resolveObservedSearchName(
            'Synthetic Alpha Sung, OCR noise',
            'synthetic alpha'
        ),
        'Synthetic Alpha'
    );
});

test('UT-SEARCH-02 | Preserve original capitalization', () => {
    assert.equal(
        resolveObservedSearchName(
            'SYNTHETIC Alpha OCR noise',
            'synthetic alpha'
        ),
        'SYNTHETIC Alpha'
    );
});

test('UT-SEARCH-03 | Missing exact prefix', () => {
    assert.equal(
        resolveObservedSearchName(
            'Synthetic Beta',
            null
        ),
        'Synthetic Beta'
    );
});

test('UT-SEARCH-04 | Reject unrelated prefix', () => {
    assert.equal(
        resolveObservedSearchName(
            'Synthetic Beta',
            'synthetic gamma'
        ),
        'Synthetic Beta'
    );
});

test('UT-SEARCH-05 | Multiword prefix', () => {
    assert.equal(
        resolveObservedSearchName(
            'Synthetic Alpha Beta OCR noise',
            'synthetic alpha beta'
        ),
        'Synthetic Alpha Beta'
    );
});

test('UT-SEARCH-06 | Normalize whitespace', () => {
    assert.equal(
        resolveObservedSearchName(
            'Synthetic   Alpha OCR noise',
            'synthetic alpha'
        ),
        'Synthetic Alpha'
    );
});

test('UT-SEARCH-07 | Empty source text', () => {
    assert.equal(
        resolveObservedSearchName('', null),
        ''
    );
});

test('UT-SEARCH-08 | Preserve numeric name', () => {
    assert.equal(
        resolveObservedSearchName(
            'Synthetic B12 OCR noise',
            'synthetic b12'
        ),
        'Synthetic B12'
    );
});
// ==========================================
// V543.1 - MULTILINE DETECTION TESTS
// ==========================================

test('UT-MULTI-01 | Preserve continuation', () => {

    const text = [
        '1 Synthetic A',
        'Thông tin bổ sung A'
    ].join('\n');

    const result = candidateLines(text);

    assert.equal(result.length, 1);

    assert.deepEqual(
        result[0].continuationLines,
        ['Thông tin bổ sung A']
    );
});

test('UT-MULTI-02 | Separate consecutive rows', () => {

    const text = [
        '1 Synthetic A',
        'Thông tin bổ sung A',
        '2 Synthetic B',
        'Thông tin bổ sung B'
    ].join('\n');

    const result = candidateLines(text);

    assert.equal(result.length, 2);

    assert.deepEqual(
        result[0].continuationLines,
        ['Thông tin bổ sung A']
    );

    assert.deepEqual(
        result[1].continuationLines,
        ['Thông tin bổ sung B']
    );
});

test('UT-MULTI-03 | Reject orphan continuation', () => {

    const result = candidateLines(
        'Thông tin bổ sung A'
    );

    assert.equal(result.length, 0);
});

test('UT-MULTI-04 | Preserve original main row', () => {

    const result = candidateLines(
        '1 Synthetic A\nThông tin bổ sung A'
    );

    assert.equal(
        result[0].raw,
        '1 Synthetic A'
    );

    assert.equal(
        result[0].clean,
        'Synthetic A'
    );
});

test('UT-MULTI-05 | Stop at section boundary', () => {

    const text = [
        '1 Synthetic A',
        'Ghi chú:',
        'Thông tin bổ sung chung'
    ].join('\n');

    const result = candidateLines(text);

    assert.equal(result.length, 1);

    assert.equal(
        result[0].continuationLines.length,
        0
    );
});

test('UT-MULTI-06 | Handle table separator', () => {

    const text = [
        '1 | Synthetic A',
        '| Thông tin bổ sung A'
    ].join('\n');

    const result = candidateLines(text);

    assert.equal(result.length, 1);

    assert.deepEqual(
        result[0].continuationLines,
        ['| Thông tin bổ sung A']
    );
});

test('UT-MULTI-07 | Require manual review', () => {

    const result = candidateLines(
        '1 Synthetic A\nThông tin bổ sung A'
    );

    assert.equal(
        result[0].continuationRequiresReview,
        true
    );
});

test('UT-MULTI-08 | Preserve source line numbers', () => {

    const text = [
        'Header',
        '1 Synthetic A',
        'Thông tin bổ sung A',
        '2 Synthetic B'
    ].join('\n');

    const result = candidateLines(text);

    assert.equal(result[0].lineNumber, 2);
    assert.equal(result[1].lineNumber, 4);
});

test('UT-MULTI-09 | Reject ambiguous attachment', () => {

    const text = [
        '1 Synthetic A',
        'Unknown OCR noise',
        'Thông tin bổ sung A'
    ].join('\n');

    const result = candidateLines(text);

    assert.equal(
        result[0].continuationLines.length,
        0
    );
});

test('UT-MULTI-10 | No continuation by default', () => {

    const result = candidateLines(
        '1 Synthetic A'
    );

    assert.deepEqual(
        result[0].continuationLines,
        []
    );

    assert.equal(
        result[0].continuationRequiresReview,
        false
    );
});
