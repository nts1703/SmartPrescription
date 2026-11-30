import test from 'node:test';
import assert from 'node:assert/strict';

import {
  verifiedInteractionLevel,
  summarizeVerifiedRisk,
  assessmentCompleteness,
  duplicateIngredientLevel,
  type VerifiedInteraction,
  type PairContext
} from '../src/lib/backend/verified-risk-policy';

const now=new Date(
  '2026-01-01T12:00:00.000Z'
);

const context:PairContext={

  ingredientAId:'A',

  ingredientBId:'B',

  dataVersionId:'test-version',

  publicationStatus:'PUBLISHED',

  mappingVerified:true
};

const row:VerifiedInteraction={

  id:'synthetic-interaction',

  ingredientAId:'A',

  ingredientBId:'B',

  dataVersionId:'test-version',

  level:'RED',

  evidence:'INTERACTION_FOUND',

  sourceSeverity:'Major',

  reviewStatus:'VERIFIED',

  reviewedById:'synthetic-reviewer',

  reviewedAt:new Date(
    '2026-01-01T00:00:00.000Z'
  ),

  sourceLocator:'synthetic-fixture',

  source:{
    name:'Synthetic unit test'
  }
};

const green:VerifiedInteraction={

  ...row,

  level:'GREEN',

  evidence:'REVIEWED_NO_INTERACTION',

  sourceSeverity:null
};

const cases:Array<[
  string,
  ()=>unknown,
  unknown
]>=[

  [
    'Verified major interaction',
    ()=>verifiedInteractionLevel(
      row,context,now
    ),
    'RED'
  ],

  [
    'Verified moderate interaction',
    ()=>verifiedInteractionLevel({
      ...row,
      level:'YELLOW',
      sourceSeverity:'Moderate'
    },context,now),
    'YELLOW'
  ],

  [
    'Verified minor interaction',
    ()=>verifiedInteractionLevel({
      ...row,
      level:'YELLOW',
      sourceSeverity:'Minor'
    },context,now),
    'YELLOW'
  ],

  [
    'Explicit reviewed no interaction',
    ()=>verifiedInteractionLevel(
      green,context,now
    ),
    'GREEN'
  ],

  [
    'Missing interaction is unknown',
    ()=>verifiedInteractionLevel(
      null,context,now
    ),
    'UNKNOWN'
  ],

  [
    'Unverified interaction',
    ()=>verifiedInteractionLevel({
      ...row,
      reviewStatus:'NEEDS_REVIEW'
    },context,now),
    'UNKNOWN'
  ],

  [
    'Rejected interaction',
    ()=>verifiedInteractionLevel({
      ...row,
      reviewStatus:'REJECTED'
    },context,now),
    'UNKNOWN'
  ],

  [
    'Missing reviewer',
    ()=>verifiedInteractionLevel({
      ...row,
      reviewedById:null
    },context,now),
    'UNKNOWN'
  ],

  [
    'Missing review date',
    ()=>verifiedInteractionLevel({
      ...row,
      reviewedAt:null
    },context,now),
    'UNKNOWN'
  ],

  [
    'Invalid review date',
    ()=>verifiedInteractionLevel({
      ...row,
      reviewedAt:'invalid'
    },context,now),
    'UNKNOWN'
  ],

  [
    'Future review date',
    ()=>verifiedInteractionLevel({
      ...row,
      reviewedAt:'2099-01-01'
    },context,now),
    'UNKNOWN'
  ],

  [
    'Missing source locator',
    ()=>verifiedInteractionLevel({
      ...row,
      sourceLocator:null
    },context,now),
    'UNKNOWN'
  ],

  [
    'Missing source name',
    ()=>verifiedInteractionLevel({
      ...row,
      source:{name:''}
    },context,now),
    'UNKNOWN'
  ],

  [
    'Draft catalog not clinical evidence',
    ()=>verifiedInteractionLevel(
      row,{
        ...context,
        publicationStatus:'DRAFT'
      },now
    ),
    'UNKNOWN'
  ],

  [
    'Unverified ingredient mapping',
    ()=>verifiedInteractionLevel(
      row,{
        ...context,
        mappingVerified:false
      },now
    ),
    'UNKNOWN'
  ],

  [
    'Cross-version interaction rejected',
    ()=>verifiedInteractionLevel({
      ...row,
      dataVersionId:'other-version'
    },context,now),
    'UNKNOWN'
  ],

  [
    'Incorrect pair rejected',
    ()=>verifiedInteractionLevel({
      ...row,
      ingredientBId:'C'
    },context,now),
    'UNKNOWN'
  ],

  [
    'Reversed pair accepted',
    ()=>verifiedInteractionLevel({
      ...row,
      ingredientAId:'B',
      ingredientBId:'A'
    },context,now),
    'RED'
  ],

  [
    'Minor is never green',
    ()=>verifiedInteractionLevel({
      ...row,
      level:'GREEN',
      sourceSeverity:'Minor'
    },context,now),
    'UNKNOWN'
  ],

  [
    'Not reviewed is never green',
    ()=>verifiedInteractionLevel({
      ...green,
      evidence:'NOT_REVIEWED'
    },context,now),
    'UNKNOWN'
  ],

  [
    'Red has highest priority',
    ()=>summarizeVerifiedRisk([
      'GREEN','YELLOW','RED'
    ]).highestLevel,
    'RED'
  ],

  [
    'Red remains with unknown pairs',
    ()=>summarizeVerifiedRisk([
      'RED','UNKNOWN'
    ]).highestLevel,
    'RED'
  ],

  [
    'Yellow remains with unknown pairs',
    ()=>summarizeVerifiedRisk([
      'YELLOW','UNKNOWN'
    ]).highestLevel,
    'YELLOW'
  ],

  [
    'Partial green is not overall green',
    ()=>summarizeVerifiedRisk([
      'GREEN','UNKNOWN'
    ]).highestLevel,
    'UNKNOWN'
  ],

  [
    'All pairs explicitly reviewed',
    ()=>summarizeVerifiedRisk([
      'GREEN','GREEN'
    ]).highestLevel,
    'GREEN'
  ],

  [
    'No pair is not green',
    ()=>summarizeVerifiedRisk([])
      .highestLevel,
    'UNKNOWN'
  ],

  [
    'Unresolved item blocks green',
    ()=>summarizeVerifiedRisk(
      ['GREEN'],[],1
    ).highestLevel,
    'UNKNOWN'
  ],

  [
    'Unknown other assessment blocks green',
    ()=>summarizeVerifiedRisk(
      ['GREEN'],['UNKNOWN']
    ).highestLevel,
    'UNKNOWN'
  ],

  [
    'Verified duplicate raises yellow',
    ()=>summarizeVerifiedRisk(
      ['GREEN'],['YELLOW']
    ).highestLevel,
    'YELLOW'
  ],

  [
    'Coverage calculation',
    ()=>assessmentCompleteness(
      6,3,0
    ).coverage,
    0.5
  ],

  [
    'Unknown pair count',
    ()=>assessmentCompleteness(
      6,3,0
    ).unknownPairs,
    3
  ],

  [
    'Incomplete when item unresolved',
    ()=>assessmentCompleteness(
      3,3,1
    ).complete,
    false
  ],

  [
    'Complete verified pair coverage',
    ()=>assessmentCompleteness(
      3,3,0
    ).complete,
    true
  ]
];

cases.forEach(
  ([name,fn,expected],index)=>{

    test(
      `UT-RISK-${index+1} | ${name}`,
      ()=>assert.equal(
        fn(),
        expected
      )
    );
  }
);

test('UT-RISK-34 | Reject invalid counts',()=>{

  assert.throws(()=>
    assessmentCompleteness(2,3,0)
  );
});

const first={

  itemId:'item-a',

  ingredientId:'ingredient-x',

  identityVerified:true
};

const second={

  ...first,

  itemId:'item-b'
};

test('UT-RISK-35 | Verified duplicate',()=>{

  assert.equal(
    duplicateIngredientLevel(
      [first,second],
      'PUBLISHED'
    ),
    'YELLOW'
  );
});

test('UT-RISK-36 | Same item is not duplicate',()=>{

  assert.equal(
    duplicateIngredientLevel(
      [first,first],
      'PUBLISHED'
    ),
    null
  );
});

test('UT-RISK-37 | Unverified duplicate',()=>{

  assert.equal(
    duplicateIngredientLevel(
      [
        first,
        {
          ...second,
          identityVerified:false
        }
      ],
      'PUBLISHED'
    ),
    'UNKNOWN'
  );
});

test('UT-RISK-38 | Draft duplicate remains unknown',()=>{

  assert.equal(
    duplicateIngredientLevel(
      [first,second],
      'DRAFT'
    ),
    'UNKNOWN'
  );
});

test('UT-RISK-39 | Different ingredients',()=>{

  assert.equal(
    duplicateIngredientLevel(
      [
        first,
        {
          ...second,
          ingredientId:'ingredient-y'
        }
      ],
      'PUBLISHED'
    ),
    null
  );
});

test('UT-RISK-40 | Empty input',()=>{

  assert.equal(
    duplicateIngredientLevel(
      [],
      'PUBLISHED'
    ),
    null
  );
});
