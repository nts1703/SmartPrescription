
import test from 'node:test';
import assert from 'node:assert/strict';

import {
    adaptiveFallback
} from '../src/lib/backend/adaptive-fallback';

function candidate(
    id: string,
    score: number,
    evidence: 'VERIFIED' | 'MISSING',
    strengthComparison = 'COMPATIBLE'
) {
    return {
        id,
        score,
        independentEvidence: evidence,
        strengthComparison,
        matchMethod: 'HYBRID_V541'
    };
}

// MAT-R51
test('MAT-R51 | Missing evidence must not suppress eligible fuzzy', () => {
    const result = adaptiveFallback([
        candidate('SYN-A', 0.99, 'MISSING'),
        candidate('SYN-B', 0.90, 'VERIFIED')
    ]);

    assert.deepEqual(
        result.candidates.map(c => c.id),
        ['SYN-B']
    );
});

// MAT-R52
test('MAT-R52 | Unknown attribute must not suppress eligible fuzzy', () => {
    const result = adaptiveFallback([
        candidate('SYN-A', 0.99, 'VERIFIED', 'UNKNOWN'),
        candidate('SYN-B', 0.90, 'VERIFIED')
    ]);

    assert.deepEqual(
        result.candidates.map(c => c.id),
        ['SYN-B']
    );
});

// MAT-R53
test('MAT-R53 | Incompatible candidate excluded before ranking', () => {
    const result = adaptiveFallback([
        candidate('SYN-A', 0.99, 'VERIFIED', 'INCOMPATIBLE'),
        candidate('SYN-B', 0.90, 'VERIFIED')
    ]);

    assert.deepEqual(
        result.candidates.map(c => c.id),
        ['SYN-B']
    );
});

// MAT-R54
test('MAT-R54 | Preserve minimum score requirement', () => {
    const result = adaptiveFallback([
        candidate('SYN-A', 0.74, 'VERIFIED')
    ]);

    assert.equal(result.status, 'UNKNOWN');
});

// MAT-R55
test('MAT-R55 | Missing evidence remains rejected', () => {
    const result = adaptiveFallback([
        candidate('SYN-A', 0.99, 'MISSING'),
        candidate('SYN-B', 0.98, 'MISSING')
    ]);

    assert.equal(result.candidates.length, 0);
    assert.equal(result.requiresReview, true);
    assert.equal(result.isConfirmed, false);
});

// MAT-R56
test('MAT-R56 | Eligible fuzzy candidates preserve ambiguity', () => {
    const result = adaptiveFallback([
        candidate('SYN-A', 0.99, 'MISSING'),
        candidate('SYN-B', 0.91, 'VERIFIED'),
        candidate('SYN-C', 0.89, 'VERIFIED')
    ]);

    assert.equal(result.status, 'AMBIGUOUS');

    assert.deepEqual(
        result.candidates.map(c => c.id),
        ['SYN-B', 'SYN-C']
    );
});
