import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    adaptiveFallback
} from '../src/lib/backend/adaptive-fallback';

const candidate = (
    id: string,
    score: number,
    matchMethod = 'HYBRID_V541',
    strengthComparison = 'UNKNOWN'
) => ({
    id,
    score,
    matchMethod,
    strengthComparison
});

test('MAT-R01 | Exact candidate retained', () => {
    const result = adaptiveFallback([
        candidate('SYN-01', 1, 'EXACT_PREFIX')
    ]);

    assert.equal(result.candidates.length, 1);
    assert.equal(result.status, 'SINGLE_CANDIDATE');
});

test('MAT-R02 | Empty input remains unknown', () => {
    const result = adaptiveFallback([]);

    assert.equal(result.candidates.length, 0);
    assert.equal(result.status, 'UNKNOWN');
});

test('MAT-R03 | Incompatible candidate rejected', () => {
    const result = adaptiveFallback([
        candidate(
            'SYN-01',
            1,
            'EXACT_PREFIX',
            'INCOMPATIBLE'
        )
    ]);

    assert.equal(result.candidates.length, 0);
});

test('MAT-R04 | Preserve exact ambiguity', () => {
    const result = adaptiveFallback([
        candidate('SYN-01', 1, 'EXACT_PREFIX'),
        candidate('SYN-02', 1, 'EXACT_PREFIX')
    ]);

    assert.equal(result.candidates.length, 2);
    assert.equal(result.status, 'AMBIGUOUS');
});

test('MAT-R05 | Maximum three candidates', () => {
    const result = adaptiveFallback(
        Array.from({ length: 5 }, (_, index) =>
            candidate(
                `SYN-${index}`,
                1,
                'EXACT_PREFIX'
            )
        )
    );

    assert.equal(result.candidates.length, 3);
});

test('MAT-R06 | Duplicate IDs removed', () => {
    const result = adaptiveFallback([
        candidate('SYN-01', 1, 'EXACT_PREFIX'),
        candidate('SYN-01', 1, 'EXACT_PREFIX')
    ]);

    assert.equal(result.candidates.length, 1);
});

test('MAT-R07 | Invalid scores rejected', () => {
    const result = adaptiveFallback([
        candidate('SYN-01', NaN),
        candidate('SYN-02', Infinity),
        candidate('SYN-03', -0.5),
        candidate('SYN-04', 1.5)
    ]);

    assert.equal(result.candidates.length, 0);
    assert.equal(result.diagnosticCandidates.length, 0);
});

test('MAT-R08 | Mandatory manual review', () => {
    const inputs = [
        [],
        [candidate('SYN-01', 1, 'EXACT_PREFIX')],
        [candidate('SYN-02', 0.95)]
    ];

    for (const input of inputs) {
        const result = adaptiveFallback(input);

        assert.equal(result.requiresReview, true);
        assert.equal(result.isConfirmed, false);
    }
});

test('MAT-R09 | Low score remains unknown', () => {
    const result = adaptiveFallback([
        candidate('SYN-01', 0.40)
    ]);

    assert.equal(result.candidates.length, 0);
    assert.equal(result.status, 'UNKNOWN');
});

test('MAT-R10 | Input is not mutated', () => {
    const input = [
        candidate('SYN-02', 0.92),
        candidate('SYN-01', 1, 'EXACT_PREFIX')
    ];

    const before = structuredClone(input);

    adaptiveFallback(input);

    assert.deepEqual(input, before);
});
test('MAT-R11 | Normalized exact regression', () => {
    const result = adaptiveFallback([
        candidate('SYN-11', 1, 'HYBRID_V541')
    ]);

    assert.equal(result.candidates.length, 1);
    assert.equal(result.status, 'SINGLE_CANDIDATE');
    assert.equal(result.requiresReview, true);
    assert.equal(result.isConfirmed, false);
});

test('MAT-R12 | Invalid identity cannot affect output', () => {
    const result = adaptiveFallback([
        candidate('', 1, 'EXACT_PREFIX'),
        candidate(' ', 1, 'EXACT_PREFIX')
    ]);

    assert.equal(result.candidates.length, 0);
    assert.equal(result.status, 'UNKNOWN');
});

test('MAT-R13 | Incompatible hybrid candidate rejected', () => {
    const result = adaptiveFallback([
        candidate(
            'SYN-13',
            1,
            'HYBRID_V541',
            'INCOMPATIBLE'
        )
    ]);

    assert.equal(result.candidates.length, 0);
    assert.equal(result.status, 'UNKNOWN');
});

test('MAT-R14 | Preserve normalized ambiguity', () => {
    const result = adaptiveFallback([
        candidate('SYN-14A', 1, 'HYBRID_V541'),
        candidate('SYN-14B', 1, 'HYBRID_V541')
    ]);

    assert.equal(result.candidates.length, 2);
    assert.equal(result.status, 'AMBIGUOUS');
});

test('MAT-R15 | Similarity alone is not identity', () => {
    const result = adaptiveFallback([
        candidate('SYN-15', 0.95, 'HYBRID_V541')
    ]);

    assert.equal(result.requiresReview, true);
    assert.equal(result.isConfirmed, false);
});