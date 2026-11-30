import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildMappingIndex,
  selectMapping
} from '../src/lib/backend/ingredient-mapping.mjs';

const row = (overrides={}) => ({
  sourceIngredientId:'DAV-A',
  targetIngredientId:'DD-A',
  reviewStatus:'NEEDS_REVIEW',
  reviewedById:null,
  reviewedAt:null,
  ...overrides
});

test('UT-MAPPING-001 | Empty input',()=>{
  assert.equal(buildMappingIndex([]).size,0);
});

test('UT-MAPPING-002 | Single candidate',()=>{
  const m=buildMappingIndex([row()]);
  assert.equal(selectMapping(m,'DAV-A'),'DD-A');
});

test('UT-MAPPING-003 | Unknown source',()=>{
  const m=buildMappingIndex([row()]);
  assert.equal(selectMapping(m,'UNKNOWN'),null);
});

test('UT-MAPPING-004 | Ambiguous mapping',()=>{
  const m=buildMappingIndex([
    row(),
    row({targetIngredientId:'DD-B'})
  ]);
  assert.equal(selectMapping(m,'DAV-A'),null);
});

test('UT-MAPPING-005 | Duplicate candidate',()=>{
  const m=buildMappingIndex([row(),row()]);
  assert.equal(m.get('DAV-A').size,1);
});

test('UT-MAPPING-006 | Rejected mapping excluded',()=>{
  const m=buildMappingIndex([
    row({reviewStatus:'REJECTED'})
  ]);
  assert.equal(selectMapping(m,'DAV-A'),null);
});

test('UT-MAPPING-007 | Missing source ID',()=>{
  assert.equal(buildMappingIndex([
    row({sourceIngredientId:null})
  ]).size,0);
});

test('UT-MAPPING-008 | Missing target ID',()=>{
  assert.equal(buildMappingIndex([
    row({targetIngredientId:null})
  ]).size,0);
});

test('UT-MAPPING-009 | Self mapping excluded',()=>{
  assert.equal(buildMappingIndex([
    row({targetIngredientId:'DAV-A'})
  ]).size,0);
});

test('UT-MAPPING-010 | Invalid review status',()=>{
  assert.equal(buildMappingIndex([
    row({reviewStatus:'INVALID'})
  ]).size,0);
});

test('UT-MAPPING-011 | Verified without reviewer',()=>{
  assert.equal(buildMappingIndex([
    row({
      reviewStatus:'VERIFIED',
      reviewedAt:new Date()
    })
  ]).size,0);
});

test('UT-MAPPING-012 | Verified without date',()=>{
  assert.equal(buildMappingIndex([
    row({
      reviewStatus:'VERIFIED',
      reviewedById:'reviewer-1'
    })
  ]).size,0);
});

test('UT-MAPPING-013 | Reviewed candidate retained',()=>{
  const m=buildMappingIndex([
    row({
      reviewStatus:'VERIFIED',
      reviewedById:'reviewer-1',
      reviewedAt:new Date()
    })
  ]);
  assert.equal(selectMapping(m,'DAV-A'),'DD-A');
});

test('UT-MAPPING-014 | Multiple independent sources',()=>{
  const m=buildMappingIndex([
    row(),
    row({
      sourceIngredientId:'DAV-B',
      targetIngredientId:'DD-B'
    })
  ]);
  assert.equal(m.size,2);
  assert.equal(selectMapping(m,'DAV-A'),'DD-A');
  assert.equal(selectMapping(m,'DAV-B'),'DD-B');
});

test('UT-MAPPING-015 | Unreviewed remains candidate',()=>{
  const m=buildMappingIndex([
    row({reviewStatus:'UNREVIEWED'})
  ]);
  assert.equal(selectMapping(m,'DAV-A'),'DD-A');
});

test('UT-MAPPING-016 | Rejected alternative ignored',()=>{
  const m=buildMappingIndex([
    row(),
    row({
      targetIngredientId:'DD-B',
      reviewStatus:'REJECTED'
    })
  ]);
  assert.equal(selectMapping(m,'DAV-A'),'DD-A');
});
