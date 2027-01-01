import test from 'node:test';
import assert from 'node:assert/strict';

import {
  screen,
  candidateLevel
} from '../src/lib/backend/analysis-engine-v3.mjs';

const entry = (itemId, ingredientId, targetId) => ({
  itemId,
  ingredientId,
  targetId,
  name: ingredientId ?? 'unknown'
});

const hit = (overrides = {}) => ({
  id: 'interaction-test',
  level: 'RED',
  evidence: 'INTERACTION_FOUND',
  sourceSeverity: 'Major',
  reviewStatus: 'NEEDS_REVIEW',
  reviewedAt: null,
  sourceLocator: 'DDInter:A:B',
  source: {
    name: 'DDInter',
    citation: 'Test source',
    url: null
  },
  ...overrides
});

const pair = (a, b) =>
  JSON.stringify([a, b].sort());

const entries = [
  entry('1', 'a', 'A'),
  entry('2', 'b', 'B')
];

const map = (value = hit()) =>
  new Map([[pair('A', 'B'), value]]);

// =====================================
// candidateLevel() unit tests
// =====================================

test('UT-INT-001 | Major -> RED candidate', () => {
  assert.equal(candidateLevel(hit()), 'RED');
});

test('UT-INT-002 | Moderate -> YELLOW candidate', () => {
  assert.equal(
    candidateLevel(hit({
      level: 'YELLOW',
      sourceSeverity: 'Moderate'
    })),
    'YELLOW'
  );
});

test('UT-INT-003 | Minor -> YELLOW candidate', () => {
  assert.equal(
    candidateLevel(hit({
      level: 'YELLOW',
      sourceSeverity: 'Minor'
    })),
    'YELLOW'
  );
});

test('UT-INT-004 | Reject legacy GREEN Minor', () => {
  assert.equal(
    candidateLevel(hit({
      level: 'GREEN',
      sourceSeverity: 'Minor'
    })),
    'UNKNOWN'
  );
});

test('UT-INT-005 | Unknown severity', () => {
  assert.equal(
    candidateLevel(hit({
      level: 'UNKNOWN',
      sourceSeverity: 'Unknown',
      evidence: 'NOT_REVIEWED'
    })),
    'UNKNOWN'
  );
});

test('UT-INT-006 | Missing interaction', () => {
  assert.equal(candidateLevel(null), 'UNKNOWN');
  assert.equal(candidateLevel(undefined), 'UNKNOWN');
});

test('UT-INT-007 | Missing source locator', () => {
  assert.equal(
    candidateLevel(hit({
      sourceLocator: null
    })),
    'UNKNOWN'
  );
});

test('UT-INT-008 | Blank source locator', () => {
  assert.equal(
    candidateLevel(hit({
      sourceLocator: '   '
    })),
    'UNKNOWN'
  );
});

test('UT-INT-009 | Missing source name', () => {
  assert.equal(
    candidateLevel(hit({
      source: {name: ''}
    })),
    'UNKNOWN'
  );

  assert.equal(
    candidateLevel(hit({
      source: null
    })),
    'UNKNOWN'
  );
});

test('UT-INT-010 | Invalid review status', () => {
  for (const status of [
    'REJECTED',
    null,
    undefined,
    'INVALID'
  ]) {
    assert.equal(
      candidateLevel(hit({
        reviewStatus: status
      })),
      'UNKNOWN'
    );
  }
});

test('UT-INT-011 | Conflicting source levels', () => {
  for (const severity of [
    'Major|Minor',
    'Moderate|Minor',
    'Major|Moderate'
  ]) {
    assert.equal(
      candidateLevel(hit({
        sourceSeverity: severity
      })),
      'UNKNOWN'
    );
  }
});

test('UT-INT-012 | Severity and level mismatch', () => {
  assert.equal(
    candidateLevel(hit({
      level: 'RED',
      sourceSeverity: 'Minor'
    })),
    'UNKNOWN'
  );
});

test('UT-INT-013 | No interaction evidence', () => {
  assert.equal(
    candidateLevel(hit({
      evidence: 'NOT_REVIEWED'
    })),
    'UNKNOWN'
  );

  assert.equal(
    candidateLevel(hit({
      level: 'GREEN',
      evidence: 'REVIEWED_NO_INTERACTION',
      reviewStatus: 'VERIFIED'
    })),
    'UNKNOWN'
  );
});

test('UT-INT-014 | Missing original severity', () => {
  assert.equal(
    candidateLevel(hit({
      sourceSeverity: null
    })),
    'UNKNOWN'
  );
});

// =====================================
// screen() unit tests
// =====================================

test('UT-ENG-001 | Empty input', () => {
  const r = screen([], new Map());

  assert.equal(r.totalIngredients, 0);
  assert.equal(r.totalPairs, 0);
  assert.equal(r.highestLevel, 'UNKNOWN');
});

test('UT-ENG-002 | One ingredient has no pair', () => {
  const r = screen(
    [entry('1', 'a', 'A')],
    new Map()
  );

  assert.equal(r.totalPairs, 0);
});

test('UT-ENG-003 | Two ingredients one pair', () => {
  const r = screen(entries, map());

  assert.equal(r.totalPairs, 1);
  assert.equal(r.candidatePairs, 1);
  assert.equal(r.highestCandidateLevel, 'RED');
});

test('UT-ENG-004 | Four ingredients six pairs', () => {
  const r = screen([
    entry('1', 'a', 'A'),
    entry('2', 'b', 'B'),
    entry('3', 'c', 'C'),
    entry('4', 'd', 'D')
  ], map());

  assert.equal(r.totalPairs, 6);
  assert.equal(r.candidatePairs, 1);
  assert.equal(r.unknownPairs, 5);
});

test('UT-ENG-005 | Missing pair remains UNKNOWN', () => {
  const r = screen(entries, new Map());

  assert.equal(r.candidatePairs, 0);
  assert.equal(r.unknownPairs, 1);
  assert.equal(r.highestLevel, 'UNKNOWN');
});

test('UT-ENG-006 | Duplicate ingredient candidate', () => {
  const r = screen([
    entry('1', 'a', 'A'),
    entry('2', 'a', 'A')
  ], new Map());

  assert.ok(
    r.alerts.some(
      a => a.type === 'DUPLICATE_INGREDIENT'
    )
  );

  assert.equal(r.totalIngredients, 1);
});

test('UT-ENG-007 | Unknown drug alert', () => {
  const r = screen([
    entry('1', null, null)
  ], new Map());

  assert.ok(
    r.alerts.some(
      a => a.type === 'UNKNOWN_DRUG'
    )
  );

  assert.deepEqual(r.unmappedItems, ['1']);
});

test('UT-ENG-008 | Unmapped ingredient pair', () => {
  const r = screen([
    entry('1', 'a', null),
    entry('2', 'b', 'B')
  ], map());

  assert.equal(r.totalPairs, 1);
  assert.equal(r.unknownPairs, 1);
});

test('UT-ENG-009 | Equivalent mapped ingredients collapse into a duplicate', () => {
  const r = screen([
    entry('1', 'a', 'A'),
    entry('2', 'b', 'A')
  ], new Map());

  assert.equal(r.totalIngredients, 1);
  assert.equal(r.totalPairs, 0);
  assert.ok(r.alerts.some(a => a.type === 'DUPLICATE_INGREDIENT'));
});

test('UT-ENG-010 | Ambiguous target remains UNKNOWN', () => {
  const r = screen([
    entry('1', 'a', 'A'),
    entry('2', 'a', 'C'),
    entry('3', 'b', 'B')
  ], map());

  assert.equal(r.totalPairs, 2);
  assert.equal(r.candidatePairs, 0);
  assert.equal(r.unknownPairs, 2);

  assert.deepEqual(
    r.unmappedItems.sort(),
    ['1', '2']
  );
});

test('UT-ENG-011 | Highest candidate RED', () => {
  const r = screen([
    ...entries,
    entry('3', 'c', 'C')
  ], new Map([
    [pair('A', 'B'), hit()],
    [pair('A', 'C'), hit({
      level: 'YELLOW',
      sourceSeverity: 'Minor'
    })]
  ]));

  assert.equal(r.candidatePairs, 2);
  assert.equal(r.highestLevel, 'RED');
});

test('UT-ENG-012 | Demo cannot verify clinical result', () => {
  const r = screen(entries, map(hit({
    reviewStatus: 'VERIFIED'
  })));

  assert.equal(r.clinicalVerified, false);
  assert.equal(r.verifiedPairs, 0);
  assert.equal(r.highestVerifiedLevel, 'UNKNOWN');
});

test('UT-ENG-013 | Legacy GREEN never becomes alert', () => {
  const r = screen(entries, map(hit({
    level: 'GREEN',
    sourceSeverity: 'Minor'
  })));

  assert.equal(r.highestLevel, 'UNKNOWN');

  assert.ok(
    r.alerts.every(a => a.level !== 'GREEN')
  );
});

test('UT-ENG-014 | Evidence snapshot preserved', () => {
  const r = screen(entries, map());

  const alert = r.alerts.find(
    a => a.type === 'INTERACTION'
  );

  assert.ok(alert);

  assert.equal(
    alert.evidenceSnapshot.sourceSeverity,
    'Major'
  );

  assert.equal(
    alert.evidenceSnapshot.reviewStatus,
    'NEEDS_REVIEW'
  );

  assert.equal(
    alert.evidenceSnapshot.clinicalVerified,
    false
  );

  assert.equal(
    alert.evidenceSnapshot.sourceLocator,
    'DDInter:A:B'
  );
});

test('UT-ENG-015 | Pair count consistency', () => {
  const r = screen([
    ...entries,
    entry('3', 'c', null)
  ], map());

  assert.equal(
    r.candidatePairs + r.unknownPairs,
    r.totalPairs
  );
});

test('UT-ENG-016 | Insufficient data warning exists', () => {
  const r = screen(entries, map());

  assert.ok(
    r.alerts.some(
      a => a.type === 'INSUFFICIENT_DATA'
    )
  );
});

test('UT-ENG-017 | Reversed input order', () => {
  const a = screen(entries, map());
  const b = screen([...entries].reverse(), map());

  assert.equal(a.totalPairs, b.totalPairs);
  assert.equal(a.candidatePairs, b.candidatePairs);
  assert.equal(a.highestLevel, b.highestLevel);
});

test('UT-ENG-018 | Combination product pair', () => {
  const r = screen([
    entry('same-item', 'a', 'A'),
    entry('same-item', 'b', 'B')
  ], map());

  assert.equal(r.totalPairs, 1);
  assert.equal(r.candidatePairs, 1);
});

test('UT-ENG-019 | Complete new and existing comparison plan', () => {
  const r = screen([
    { ...entry('new-1', 'a', 'A'), source: 'NEW', medicationName: 'New A' },
    { ...entry('new-2', 'b', 'B'), source: 'NEW', medicationName: 'New B' },
    { ...entry('old-1', 'c', 'C'), source: 'EXISTING', medicationName: 'Old C', prescriptionId: 'rx-old' },
    { ...entry('old-2', 'd', 'D'), source: 'EXISTING', medicationName: 'Old D', prescriptionId: 'rx-old' }
  ], new Map());

  assert.equal(r.totalPairs, 6);
  assert.equal(r.checkedPairs.filter(p => p.comparisonType === 'WITHIN_NEW').length, 1);
  assert.equal(r.checkedPairs.filter(p => p.comparisonType === 'NEW_VS_EXISTING').length, 4);
  assert.equal(r.checkedPairs.filter(p => p.comparisonType === 'EXISTING_VS_EXISTING').length, 1);
  assert.equal(r.unknownPairs, 6);
});

test('UT-ENG-020 | Mapped paracetamol and acetaminophen deduplicate across sources', () => {
  const r = screen([
    { ...entry('new-para', 'dav-para', 'DD14'), source: 'NEW', medicationName: 'Paracetamol' },
    { ...entry('old-aceta', 'dav-aceta', 'DD14'), source: 'EXISTING', medicationName: 'Acetaminophen', prescriptionId: 'rx-old' }
  ], new Map());

  assert.equal(r.totalIngredients, 1);
  assert.equal(r.totalPairs, 0);
  const duplicate = r.alerts.find(a => a.type === 'DUPLICATE_INGREDIENT');
  assert.equal(duplicate?.comparisonType, 'NEW_VS_EXISTING');
  assert.deepEqual(duplicate?.affectedItems, ['new-para', 'old-aceta']);
});
