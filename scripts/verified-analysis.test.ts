import test from 'node:test';
import assert from 'node:assert/strict';

import {
  evaluateVerifiedAnalysis,
  type VerifiedEntry
} from '../src/lib/backend/verified-analysis';

import type {
  VerifiedInteraction
} from '../src/lib/backend/verified-risk-policy';

const version={

  id:'synthetic-version',

  status:'PUBLISHED'
};

const a:VerifiedEntry={

  itemId:'item-a',

  ingredientId:'A',

  targetId:'TA',

  name:'Synthetic A',

  identityVerified:true,

  mappingVerified:true
};

const b:VerifiedEntry={

  ...a,

  itemId:'item-b',

  ingredientId:'B',

  targetId:'TB',

  name:'Synthetic B'
};

const c:VerifiedEntry={

  ...a,

  itemId:'item-c',

  ingredientId:'C',

  targetId:'TC',

  name:'Synthetic C'
};

const major:VerifiedInteraction={

  id:'synthetic-interaction',

  ingredientAId:'TA',

  ingredientBId:'TB',

  dataVersionId:version.id,

  level:'RED',

  evidence:'INTERACTION_FOUND',

  sourceSeverity:'Major',

  reviewStatus:'VERIFIED',

  reviewedById:'synthetic-reviewer',

  reviewedAt:'2026-01-01T00:00:00Z',

  sourceLocator:'synthetic-fixture',

  source:{
    name:'Synthetic test'
  }
};

function map(
  rows:VerifiedInteraction[]=[]
){

  return new Map(

    rows.map(row=>[

      JSON.stringify([
        row.ingredientAId,
        row.ingredientBId
      ].sort()),

      row
    ])
  );
}

const green:VerifiedInteraction={

  ...major,

  level:'GREEN',

  evidence:'REVIEWED_NO_INTERACTION',

  sourceSeverity:null
};

test('UT-VA-01 | Verified red pair',()=>{

  const result=evaluateVerifiedAnalysis(
    [a,b],map([major]),version
  );

  assert.equal(
    result.highestLevel,'RED'
  );

  assert.equal(
    result.verifiedPairs,1
  );
});

test('UT-VA-02 | Draft is unknown',()=>{

  const result=evaluateVerifiedAnalysis(
    [a,b],map([major]),
    {...version,status:'DRAFT'}
  );

  assert.equal(
    result.highestLevel,'UNKNOWN'
  );

  assert.equal(
    result.verifiedPairs,0
  );
});

test('UT-VA-03 | Missing pair is unknown',()=>{

  const result=evaluateVerifiedAnalysis(
    [a,b],map(),version
  );

  assert.equal(
    result.unknownPairs,1
  );
});

test('UT-VA-04 | Three ingredients produce three pairs',()=>{

  const result=evaluateVerifiedAnalysis(
    [a,b,c],map(),version
  );

  assert.equal(
    result.totalPairs,3
  );
});

test('UT-VA-05 | Partial red remains red',()=>{

  const result=evaluateVerifiedAnalysis(
    [a,b,c],map([major]),version
  );

  assert.equal(
    result.highestLevel,'RED'
  );

  assert.equal(
    result.unknownPairs,2
  );

  assert.equal(
    result.fullyAssessed,false
  );
});

test('UT-VA-06 | Partial green remains unknown',()=>{

  const result=evaluateVerifiedAnalysis(
    [a,b,c],map([green]),version
  );

  assert.equal(
    result.highestLevel,'UNKNOWN'
  );
});

test('UT-VA-07 | Explicit complete green',()=>{

  const result=evaluateVerifiedAnalysis(
    [a,b],map([green]),version
  );

  assert.equal(
    result.highestLevel,'GREEN'
  );
});

test('UT-VA-08 | Unverified mapping blocks evaluation',()=>{

  const result=evaluateVerifiedAnalysis(

    [a,{...b,mappingVerified:false}],

    map([major]),

    version
  );

  assert.equal(
    result.highestLevel,'UNKNOWN'
  );

  assert.deepEqual(
    result.unresolvedItemIds,
    ['item-b']
  );
});

test('UT-VA-09 | Unverified identity blocks evaluation',()=>{

  const result=evaluateVerifiedAnalysis(

    [{...a,identityVerified:false},b],

    map([major]),

    version
  );

  assert.equal(
    result.verifiedPairs,0
  );
});

test('UT-VA-10 | Missing ingredient blocks green',()=>{

  const result=evaluateVerifiedAnalysis(

    [
      a,b,

      {
        ...c,
        ingredientId:null,
        targetId:null
      }
    ],

    map([green]),

    version
  );

  assert.equal(
    result.highestLevel,'UNKNOWN'
  );

  assert.equal(
    result.unresolvedItems,1
  );
});

test('UT-VA-11 | Verified duplicate',()=>{

  const result=evaluateVerifiedAnalysis(

    [
      a,

      {...a,itemId:'item-other'}
    ],

    map(),

    version
  );

  assert.equal(
    result.highestLevel,'YELLOW'
  );

  assert.equal(
    result.duplicates.length,1
  );
});

test('UT-VA-12 | Suspected duplicate is unknown',()=>{

  const result=evaluateVerifiedAnalysis(

    [
      a,

      {
        ...a,
        itemId:'item-other',
        identityVerified:false
      }
    ],

    map(),

    version
  );

  assert.equal(
    result.highestLevel,'UNKNOWN'
  );
});

test('UT-VA-13 | Same item is not duplicate',()=>{

  const result=evaluateVerifiedAnalysis(
    [a,a],map(),version
  );

  assert.equal(
    result.duplicates.length,0
  );
});

test('UT-VA-14 | Conflicting mapping is unknown',()=>{

  const result=evaluateVerifiedAnalysis(

    [
      a,

      {
        ...a,
        itemId:'item-other',
        targetId:'TC'
      },

      b
    ],

    map([major]),

    version
  );

  assert.equal(
    result.verifiedPairs,0
  );
});

test('UT-VA-15 | Empty analysis is unknown',()=>{

  const result=evaluateVerifiedAnalysis(
    [],map(),version
  );

  assert.equal(
    result.totalPairs,0
  );

  assert.equal(
    result.highestLevel,'UNKNOWN'
  );
});
