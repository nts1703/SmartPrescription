
import test from 'node:test';
import assert from 'node:assert/strict';

import {
    adaptiveFallback
} from '../src/lib/backend/adaptive-fallback';

type Evidence = 'VERIFIED' | 'MISSING';

function candidate(
    id: string,
    score = 0.95,
    evidence: Evidence = 'VERIFIED',
    strengthComparison = 'COMPATIBLE',
    matchMethod = 'HYBRID_V541'
) {
    return {
        id,
        score,
        independentEvidence: evidence,
        strengthComparison,
        matchMethod
    };
}

// MAT-R36
test('MAT-R36 | Multiple eligible fuzzy candidates', () => {
    const result = adaptiveFallback([
        candidate('SYN-A', 0.95),
        candidate('SYN-B', 0.93)
    ]);

    assert.equal(result.status, 'AMBIGUOUS');
    assert.equal(result.candidates.length, 2);
});

// MAT-R37
test('MAT-R37 | Maximum three fuzzy candidates', () => {
    const result = adaptiveFallback([
        candidate('SYN-A', 0.98),
        candidate('SYN-B', 0.97),
        candidate('SYN-C', 0.96),
        candidate('SYN-D', 0.95)
    ]);

    assert.equal(result.candidates.length, 3);
});

// MAT-R38
test('MAT-R38 | Fuzzy candidate ranking', () => {
    const result = adaptiveFallback([
        candidate('SYN-C', 0.92),
        candidate('SYN-A', 0.96),
        candidate('SYN-B', 0.94)
    ]);

    assert.deepEqual(
        result.candidates.map(c => c.id),
        ['SYN-A', 'SYN-B', 'SYN-C']
    );
});

// MAT-R39
test('MAT-R39 | Duplicate fuzzy IDs', () => {
    const result = adaptiveFallback([
        candidate('SYN-A', 0.95),
        candidate('SYN-A', 0.94)
    ]);

    assert.equal(result.candidates.length, 1);
});

// MAT-R40
test('MAT-R40 | Minimum threshold boundary', () => {
    const result = adaptiveFallback([
        candidate('SYN-A', 0.75)
    ]);

    assert.equal(result.candidates.length, 1);
});

// MAT-R41
test('MAT-R41 | Below minimum threshold', () => {
    const result = adaptiveFallback([
        candidate('SYN-A', 0.749)
    ]);

    assert.equal(result.status, 'UNKNOWN');
});

// MAT-R42
test('MAT-R42 | Adaptive gap boundary', () => {
    const result = adaptiveFallback([
        candidate('SYN-A', 0.95),
        candidate('SYN-B', 0.90)
    ]);

    assert.equal(result.candidates.length, 2);
});

// MAT-R43
test('MAT-R43 | Outside adaptive score gap', () => {
    const result = adaptiveFallback([
        candidate('SYN-A', 0.95),
        candidate('SYN-B', 0.89)
    ]);

    assert.deepEqual(
        result.candidates.map(c => c.id),
        ['SYN-A']
    );
});

// MAT-R44
test('MAT-R44 | Unknown attribute blocks fuzzy', () => {
    const result = adaptiveFallback([
        candidate('SYN-A', 0.98, 'VERIFIED', 'UNKNOWN')
    ]);

    assert.equal(result.status, 'UNKNOWN');
});

// MAT-R45
test('MAT-R45 | Incompatible attribute blocks fuzzy', () => {
    const result = adaptiveFallback([
        candidate('SYN-A', 0.98, 'VERIFIED', 'INCOMPATIBLE')
    ]);

    assert.equal(result.candidates.length, 0);
});

// MAT-R46
test('MAT-R46 | Exact overrides verified fuzzy', () => {
    const result = adaptiveFallback([
        candidate('SYN-FUZZY', 0.99),
        candidate(
            'SYN-EXACT',
            1,
            'MISSING',
            'COMPATIBLE',
            'EXACT_PREFIX'
        )
    ]);

    assert.deepEqual(
        result.candidates.map(c => c.id),
        ['SYN-EXACT']
    );
});

// MAT-R47
test('MAT-R47 | Invalid evidence rejected at runtime', () => {
    const invalid = {
        ...candidate('SYN-A', 0.98),
        independentEvidence: 'INVALID' as Evidence
    };

    const result = adaptiveFallback([invalid]);

    assert.equal(result.status, 'UNKNOWN');
});

// MAT-R48
test('MAT-R48 | Missing evidence remains diagnostic', () => {
    const input = {
        id: 'SYN-A',
        score: 0.98,
        matchMethod: 'HYBRID_V541',
        strengthComparison: 'COMPATIBLE'
    };

    const result = adaptiveFallback([input]);

    assert.equal(result.candidates.length, 0);
    assert.equal(result.diagnosticCandidates.length, 1);
});

// MAT-R49
test('MAT-R49 | Fuzzy result always requires review', () => {
    const result = adaptiveFallback([
        candidate('SYN-A', 0.95)
    ]);

    assert.equal(result.candidates.length, 1);
    assert.equal(result.requiresReview, true);
    assert.equal(result.isConfirmed, false);
});

// MAT-R50
test('MAT-R50 | Fuzzy input remains unchanged', () => {
    const input = [
        candidate('SYN-B', 0.93),
        candidate('SYN-A', 0.95)
    ];

    const before = JSON.stringify(input);

    adaptiveFallback(input);

    assert.equal(JSON.stringify(input), before);
});
