import test from 'node:test';
import assert from 'node:assert/strict';

import {
  historyQuerySchema,
  eligibleHistory,
  eligibleActiveMedication
} from '../src/lib/backend/history-policy';

const rx={

  status:'CONFIRMED',

  revision:2,

  confirmedRevision:2
};

const item={

  isConfirmed:true,

  usageStatus:'ACTIVE'
};

const cases:Array<[
  string,
  ()=>unknown,
  unknown
]>=[

  [
    'Default page',
    ()=>historyQuerySchema.parse({}).page,
    1
  ],

  [
    'Default limit',
    ()=>historyQuerySchema.parse({}).limit,
    20
  ],

  [
    'Valid query',
    ()=>historyQuerySchema.safeParse({
      q:'test',
      page:'2',
      limit:'10'
    }).success,
    true
  ],

  [
    'Reject excessive limit',
    ()=>historyQuerySchema.safeParse({
      limit:1000
    }).success,
    false
  ],

  [
    'Reject invalid date',
    ()=>historyQuerySchema.safeParse({
      from:'2026-02-30'
    }).success,
    false
  ],

  [
    'Reject reversed dates',
    ()=>historyQuerySchema.safeParse({
      from:'2026-12-01',
      to:'2026-01-01'
    }).success,
    false
  ],

  [
    'Reject draft filter',
    ()=>historyQuerySchema.safeParse({
      status:'DRAFT'
    }).success,
    false
  ],

  [
    'Reject caller supplied user ID',
    ()=>historyQuerySchema.safeParse({
      userId:'other-user'
    }).success,
    false
  ],

  [
    'Confirmed revision eligible',
    ()=>eligibleHistory(
      'CONFIRMED',2,2
    ),
    true
  ],

  [
    'Analyzed revision eligible',
    ()=>eligibleHistory(
      'ANALYZED',2,2
    ),
    true
  ],

  [
    'Draft excluded',
    ()=>eligibleHistory(
      'DRAFT',2,2
    ),
    false
  ],

  [
    'Stale confirmation excluded',
    ()=>eligibleHistory(
      'CONFIRMED',3,2
    ),
    false
  ],

  [
    'Active confirmed medication',
    ()=>eligibleActiveMedication(
      rx,item
    ),
    true
  ],

  [
    'Stopped medication excluded',
    ()=>eligibleActiveMedication(
      rx,
      {...item,usageStatus:'STOPPED'}
    ),
    false
  ],

  [
    'Unconfirmed medication excluded',
    ()=>eligibleActiveMedication(
      rx,
      {...item,isConfirmed:false}
    ),
    false
  ]
];

cases.forEach(
  ([name,fn,expected],index)=>{

    test(
      `UT-HISTORY-${index+1} | ${name}`,
      ()=>assert.equal(fn(),expected)
    );
  }
);
