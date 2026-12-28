import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adaptiveFallback } from '../src/lib/backend/adaptive-fallback';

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

test('V549 exact candidate retained', () => {
    const result = adaptiveFallback([
        candidate('SYN-1', 1, 'EXACT_PREFIX')
    ]);

    assert.equal(result.candidates.length, 1);
    assert.equal(result.status, 'SINGLE_CANDIDATE');
});

test('V549 fuzzy result remains diagnostic', () => {
    const result = adaptiveFallback([
        candidate('SYN-1', 0.95)
    ]);

    assert.equal(result.candidates.length, 0);
    assert.equal(result.diagnosticCandidates.length, 1);
    assert.equal(result.status, 'UNKNOWN');
});

test('V549 rejects incompatible evidence', () => {
    const result = adaptiveFallback([
        candidate(
            'SYN-1', 1,
            'EXACT_PREFIX', 'INCOMPATIBLE'
        )
    ]);

    assert.equal(result.candidates.length, 0);
});

test('V549 preserves ambiguity', () => {
    const result = adaptiveFallback([
        candidate('SYN-1', 1, 'EXACT_PREFIX'),
        candidate('SYN-2', 1, 'EXACT_PREFIX')
    ]);

    assert.equal(result.status, 'AMBIGUOUS');
    assert.equal(result.candidates.length, 2);
});

test('V549 unknown input', () => {
    const result = adaptiveFallback([]);

    assert.equal(result.status, 'UNKNOWN');
    assert.equal(result.candidates.length, 0);
});

test('V549 mandatory review', () => {
    const result = adaptiveFallback([
        candidate('SYN-1', 1, 'EXACT_PREFIX')
    ]);

    assert.equal(result.requiresReview, true);
    assert.equal(result.isConfirmed, false);
});

test('V549 adaptive score gap', () => {
    const result = adaptiveFallback([
        candidate('SYN-1', 0.95),
        candidate('SYN-2', 0.92),
        candidate('SYN-3', 0.80)
    ]);

    assert.equal(
        result.diagnosticCandidates.length, 2
    );
});

test('V549 maximum three candidates', () => {
    const result = adaptiveFallback(
        Array.from({length: 5}, (_, i) =>
            candidate(
                `SYN-${i}`, 1, 'EXACT_PREFIX'
            )
        )
    );

    assert.equal(result.candidates.length, 3);
});

test('V549 invalid scores rejected', () => {
    const result = adaptiveFallback([
        candidate('SYN-1', NaN),
        candidate('SYN-2', Infinity),
        candidate('SYN-3', 1.5)
    ]);

    assert.equal(
        result.diagnosticCandidates.length, 0
    );
});

test('V549 duplicate candidates removed', () => {
    const result = adaptiveFallback([
        candidate('SYN-1', 1, 'EXACT_PREFIX'),
        candidate('SYN-1', 1, 'EXACT_PREFIX')
    ]);

    assert.equal(result.candidates.length, 1);
});