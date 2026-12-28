import test from 'node:test';
import assert from 'node:assert/strict';

import {
    adaptiveFallback
} from '../src/lib/backend/adaptive-fallback';

type Evidence = 'VERIFIED' | 'MISSING';

function candidate(
    id: string,
    score = 0.95,
    matchMethod = 'HYBRID_V541',
    strengthComparison = 'COMPATIBLE',
    independentEvidence: Evidence = 'MISSING'
) {
    return {
        id,
        score,
        matchMethod,
        strengthComparison,
        independentEvidence
    };
}

function ids(
    result: ReturnType<typeof adaptiveFallback>
) {
    return result.candidates.map(c => c.id);
}

// MAT-R16: independently verified evidence
test('MAT-R16 | Fuzzy with independent evidence', () => {
    const result = adaptiveFallback([
        candidate('SYN-16', 0.95, 'HYBRID_V541',
            'COMPATIBLE', 'VERIFIED')
    ]);

    assert.deepEqual(ids(result), ['SYN-16']);
});

// MAT-R17
test('MAT-R17 | High similarity without evidence', () => {
    const result = adaptiveFallback([
        candidate('SYN-17', 0.98)
    ]);

    assert.equal(result.status, 'UNKNOWN');
});

// MAT-R18
test('MAT-R18 | Compatible attribute alone', () => {
    const result = adaptiveFallback([
        candidate('SYN-18', 0.99)
    ]);

    assert.equal(result.candidates.length, 0);
});

// MAT-R19
test('MAT-R19 | Missing attribute and evidence', () => {
    const result = adaptiveFallback([
        candidate('SYN-19', 0.96, 'HYBRID_V541',
            'UNKNOWN')
    ]);

    assert.equal(result.status, 'UNKNOWN');
});

// MAT-R20
test('MAT-R20 | Synthetic hard negative', () => {
    const result = adaptiveFallback([
        candidate('SYN-20', 0.92)
    ]);

    assert.equal(result.status, 'UNKNOWN');
});

// MAT-R21
test('MAT-R21 | Lower similarity hard negative', () => {
    const result = adaptiveFallback([
        candidate('SYN-21', 0.80)
    ]);

    assert.equal(result.status, 'UNKNOWN');
});

// MAT-R22
test('MAT-R22 | Reject incompatible candidate', () => {
    const result = adaptiveFallback([
        candidate('SYN-22', 0.99, 'HYBRID_V541',
            'INCOMPATIBLE', 'VERIFIED')
    ]);

    assert.equal(result.candidates.length, 0);
});

// MAT-R23
test('MAT-R23 | Missing strength remains conservative', () => {
    const result = adaptiveFallback([
        candidate('SYN-23', 0.95, 'HYBRID_V541',
            'UNKNOWN')
    ]);

    assert.equal(result.status, 'UNKNOWN');
});

// MAT-R24
test('MAT-R24 | Exact priority', () => {
    const result = adaptiveFallback([
        candidate('SYN-FUZZY', 0.95),
        candidate('SYN-EXACT', 1, 'EXACT_PREFIX')
    ]);

    assert.deepEqual(ids(result), ['SYN-EXACT']);
});

// MAT-R25
test('MAT-R25 | Normalized exact preserved', () => {
    const result = adaptiveFallback([
        candidate('SYN-25', 1)
    ]);

    assert.deepEqual(ids(result), ['SYN-25']);
});

// MAT-R26
test('MAT-R26 | Preserve exact ambiguity', () => {
    const result = adaptiveFallback([
        candidate('SYN-26A', 1),
        candidate('SYN-26B', 1)
    ]);

    assert.equal(result.status, 'AMBIGUOUS');
});

// MAT-R27
test('MAT-R27 | Maximum three candidates', () => {
    const result = adaptiveFallback([
        candidate('SYN-A', 1),
        candidate('SYN-B', 1),
        candidate('SYN-C', 1),
        candidate('SYN-D', 1)
    ]);

    assert.equal(result.candidates.length, 3);
});

// MAT-R28
test('MAT-R28 | Duplicate IDs removed', () => {
    const result = adaptiveFallback([
        candidate('SYN-28', 1),
        candidate('SYN-28', 1)
    ]);

    assert.equal(result.candidates.length, 1);
});

// MAT-R29
test('MAT-R29 | Invalid scores rejected', () => {
    const result = adaptiveFallback([
        candidate('SYN-A', NaN),
        candidate('SYN-B', Infinity),
        candidate('SYN-C', -0.1),
        candidate('SYN-D', 1.1)
    ]);

    assert.equal(result.candidates.length, 0);
});

// MAT-R30
test('MAT-R30 | Unsupported method rejected', () => {
    const result = adaptiveFallback([
        candidate('SYN-30', 1, 'INVALID_METHOD')
    ]);

    assert.equal(result.candidates.length, 0);
});

// MAT-R31
test('MAT-R31 | Below diagnostic threshold', () => {
    const result = adaptiveFallback([
        candidate('SYN-31', 0.74)
    ]);

    assert.equal(result.diagnosticCandidates.length, 0);
});

// MAT-R32
test('MAT-R32 | Deterministic diagnostic ranking', () => {
    const result = adaptiveFallback([
        candidate('SYN-C', 0.91),
        candidate('SYN-B', 0.95),
        candidate('SYN-A', 0.95)
    ]);

    assert.deepEqual(
        result.diagnosticCandidates.map(c => c.id),
        ['SYN-A', 'SYN-B', 'SYN-C']
    );
});

// MAT-R33
test('MAT-R33 | Input is not mutated', () => {
    const input = [
        candidate('SYN-A', 0.92),
        candidate('SYN-B', 0.95)
    ];

    const before = JSON.stringify(input);

    adaptiveFallback(input);

    assert.equal(JSON.stringify(input), before);
});

// MAT-R34
test('MAT-R34 | Manual review required', () => {
    const result = adaptiveFallback([
        candidate('SYN-34', 0.99)
    ]);

    assert.equal(result.requiresReview, true);
});

// MAT-R35
test('MAT-R35 | Never automatically confirmed', () => {
    const result = adaptiveFallback([
        candidate('SYN-35', 1)
    ]);

    assert.equal(result.isConfirmed, false);
});