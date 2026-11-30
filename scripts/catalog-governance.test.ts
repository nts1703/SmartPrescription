import test from 'node:test';
import assert from 'node:assert/strict';

import {

  governanceSchema,

  canChangeVersionStatus,

  canReviewVersion,

  reviewTimestampMatches,

  validateInteractionEvidence,

  canSubmitForReview

} from '../src/lib/backend/catalog-governance-policy';

const counts={

  drugs:10,

  ingredients:5,

  imports:7,

  incompleteImports:0
};

const evidence={

  level:'RED',

  evidence:'INTERACTION_FOUND',

  sourceSeverity:'Major',

  sourceLocator:'synthetic-fixture',

  mechanism:'Synthetic mechanism',

  clinicalEffect:'Synthetic effect',

  recommendation:'Synthetic recommendation'
};

const createVersion={

  action:'CREATE_VERSION',

  version:'synthetic-test-v1',

  description:'Test version only'
};

const cases:Array<[

  string,

  ()=>unknown,

  unknown

]>=[

  [
    'Draft to review',
    ()=>canChangeVersionStatus(
      'DRAFT','IN_REVIEW'
    ),
    true
  ],

  [
    'Review to draft',
    ()=>canChangeVersionStatus(
      'IN_REVIEW','DRAFT'
    ),
    true
  ],

  [
    'Published cannot be edited',
    ()=>canChangeVersionStatus(
      'PUBLISHED','DRAFT'
    ),
    false
  ],

  [
    'Archived cannot be reopened',
    ()=>canChangeVersionStatus(
      'ARCHIVED','DRAFT'
    ),
    false
  ],

  [
    'Direct publication rejected',
    ()=>canChangeVersionStatus(
      'DRAFT','PUBLISHED'
    ),
    false
  ],

  [
    'Review state required',
    ()=>canReviewVersion('IN_REVIEW'),
    true
  ],

  [
    'Draft clinical review rejected',
    ()=>canReviewVersion('DRAFT'),
    false
  ],

  [
    'Complete import ready for review',
    ()=>canSubmitForReview(counts),
    true
  ],

  [
    'Empty catalog rejected',
    ()=>canSubmitForReview({
      ...counts,drugs:0
    }),
    false
  ],

  [
    'Incomplete import rejected',
    ()=>canSubmitForReview({
      ...counts,incompleteImports:1
    }),
    false
  ],

  [
    'Negative counts rejected',
    ()=>canSubmitForReview({
      ...counts,ingredients:-1
    }),
    false
  ],

  [
    'No import rejected',
    ()=>canSubmitForReview({
      ...counts,imports:0
    }),
    false
  ],

  [
    'Valid version creation',
    ()=>governanceSchema.safeParse(
      createVersion
    ).success,
    true
  ],

  [
    'Caller cannot set publisher',
    ()=>governanceSchema.safeParse({
      ...createVersion,
      publishedById:'fake-admin'
    }).success,
    false
  ],

  [
    'Unsupported publication action',
    ()=>governanceSchema.safeParse({
      action:'PUBLISH_VERSION',
      versionId:'test'
    }).success,
    false
  ],

  [
    'Complete major evidence',
    ()=>validateInteractionEvidence(
      evidence
    ),
    true
  ],

  [
    'Missing source rejected',
    ()=>validateInteractionEvidence({
      ...evidence,
      sourceLocator:null
    }),
    false
  ],

  [
    'Missing mechanism rejected',
    ()=>validateInteractionEvidence({
      ...evidence,
      mechanism:null
    }),
    false
  ],

  [
    'Missing recommendation rejected',
    ()=>validateInteractionEvidence({
      ...evidence,
      recommendation:null
    }),
    false
  ],

  [
    'Minor cannot be green',
    ()=>validateInteractionEvidence({
      ...evidence,
      level:'GREEN',
      sourceSeverity:'Minor'
    }),
    false
  ],

  [
    'Explicit reviewed no interaction',
    ()=>validateInteractionEvidence({
      ...evidence,
      level:'GREEN',
      evidence:'REVIEWED_NO_INTERACTION'
    }),
    true
  ],

  [
    'Exact review timestamp',
    ()=>reviewTimestampMatches(

      new Date('2026-01-01T00:00:00Z'),

      '2026-01-01T00:00:00.000Z'
    ),
    true
  ],

  [
    'Stale review timestamp',
    ()=>reviewTimestampMatches(

      new Date('2026-01-01T00:00:01Z'),

      '2026-01-01T00:00:00.000Z'
    ),
    false
  ],

  [
    'Invalid review timestamp',
    ()=>reviewTimestampMatches(

      new Date('2026-01-01T00:00:00Z'),

      'invalid'
    ),
    false
  ]
];

cases.forEach(
  ([name,fn,expected],index)=>{

    test(

      `UT-GOV-${index+1} | ${name}`,

      ()=>assert.equal(
        fn(),expected
      )
    );
  }
);
