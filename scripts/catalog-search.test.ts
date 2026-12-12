import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildFuzzyCatalogEntry,
  rankFuzzyCatalogEntries
} from '../src/lib/backend/catalog';

const sampleEntries = [
  buildFuzzyCatalogEntry({
    id: 'drug-1',
    name: 'Augmentin 625mg tablets',
    dosageForm: 'Viên nén bao phim',
    manufacturer: 'SmithKline Beecham'
  }),
  buildFuzzyCatalogEntry({
    id: 'drug-2',
    name: 'Paracetamol 500mg',
    dosageForm: 'Viên nén',
    manufacturer: 'DHG Pharma'
  }),
  buildFuzzyCatalogEntry({
    id: 'drug-3',
    name: 'Amoxicillin 500mg',
    dosageForm: 'Viên nang cứng',
    manufacturer: 'Imexpharm'
  }),
  buildFuzzyCatalogEntry({
    id: 'drug-4',
    name: 'Efferalgan 500mg',
    dosageForm: 'Viên nén sủi bọt',
    manufacturer: 'UPSA'
  })
];

test('UT-CATALOG-FUZZY-001 | Match misspelled Augmentin (BUG-09)', () => {
  const results = rankFuzzyCatalogEntries('Augmetin', sampleEntries);
  assert.equal(results.length, 1);
  assert.equal(results[0].id, 'drug-1');
  assert.ok(results[0].score >= 0.85);
});

test('UT-CATALOG-FUZZY-002 | Match misspelled Paracetamol and Amoxicillin (BUG-09)', () => {
  const para = rankFuzzyCatalogEntries('Paracetmol', sampleEntries);
  assert.equal(para[0]?.id, 'drug-2');

  const amox = rankFuzzyCatalogEntries('Amoxcilin', sampleEntries);
  assert.equal(amox[0]?.id, 'drug-3');
});

test('UT-CATALOG-FUZZY-003 | Respect dosageForm and manufacturer filters during fuzzy search', () => {
  const filteredOut = rankFuzzyCatalogEntries('Paracetmol', sampleEntries, {
    dosageForm: 'Viên nang'
  });
  assert.equal(filteredOut.length, 0);

  const matched = rankFuzzyCatalogEntries('Paracetmol', sampleEntries, {
    manufacturer: 'DHG'
  });
  assert.equal(matched[0]?.id, 'drug-2');
});

test('UT-CATALOG-FUZZY-004 | Reject too-short queries and unrelated noise', () => {
  assert.equal(rankFuzzyCatalogEntries('ab', sampleEntries).length, 0);
  assert.equal(rankFuzzyCatalogEntries('xyzqwerty', sampleEntries).length, 0);
});