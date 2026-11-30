import test from 'node:test';
import assert from 'node:assert/strict';

import {
  assessDosage,
  type DoseRule,
  type DosageContext
} from '../src/lib/backend/dosage-assessment';

const context:DosageContext={

  ingredientId:'synthetic-A',

  dataVersionId:'test-version',

  publicationStatus:'PUBLISHED',

  route:'oral',

  dosageForm:'tablet',

  ageYears:30
};

const dose={

  verified:true,

  basis:'PER_UNIT' as const,

  strengthValue:100,

  strengthUnit:'mg',

  basisUnit:'tablet',

  dosePerIntake:2,

  doseUnit:'tablet',

  frequencyPerDay:3
};

const rule:DoseRule={

  id:'synthetic-rule',

  ingredientId:'synthetic-A',

  dataVersionId:'test-version',

  reviewStatus:'VERIFIED',

  reviewedById:'test-reviewer',

  reviewedAt:'2026-01-01T00:00:00Z',

  sourceLocator:'synthetic-only',

  route:'oral',

  dosageForm:'tablet',

  doseUnit:'mg',

  maxDailyDose:600,

  maxSingleDose:300
};

const cases:Array<[
  string,
  ()=>unknown,
  unknown
]>=[

  [
    'Equal daily limit',
    ()=>assessDosage(
      [dose],[rule],context
    ).status,
    'WITHIN_EVALUATED_LIMIT'
  ],

  [
    'Daily dose calculation',
    ()=>assessDosage(
      [dose],[rule],context
    ).dailyDose,
    600
  ],

  [
    'Exceeds daily limit',
    ()=>assessDosage(
      [dose],
      [{...rule,maxDailyDose:500}],
      context
    ).level,
    'RED'
  ],

  [
    'Exceeds single limit',
    ()=>assessDosage(
      [dose],
      [{...rule,maxSingleDose:150}],
      context
    ).level,
    'RED'
  ],

  [
    'Aggregate same ingredient',
    ()=>assessDosage(
      [dose,dose],[rule],context
    ).dailyDose,
    1200
  ],

  [
    'No rule',
    ()=>assessDosage(
      [dose],[],context
    ).status,
    'UNKNOWN'
  ],

  [
    'Unverified rule',
    ()=>assessDosage(
      [dose],
      [{...rule,reviewStatus:'NEEDS_REVIEW'}],
      context
    ).status,
    'UNKNOWN'
  ],

  [
    'Draft catalog',
    ()=>assessDosage(
      [dose],[rule],
      {...context,publicationStatus:'DRAFT'}
    ).status,
    'UNKNOWN'
  ],

  [
    'Unverified dose',
    ()=>assessDosage(
      [{...dose,verified:false}],
      [rule],context
    ).status,
    'UNKNOWN'
  ],

  [
    'Wrong route',
    ()=>assessDosage(
      [dose],
      [{...rule,route:'other'}],
      context
    ).status,
    'UNKNOWN'
  ],

  [
    'Wrong ingredient',
    ()=>assessDosage(
      [dose],
      [{...rule,ingredientId:'other'}],
      context
    ).status,
    'UNKNOWN'
  ],

  [
    'Wrong data version',
    ()=>assessDosage(
      [dose],
      [{...rule,dataVersionId:'other'}],
      context
    ).status,
    'UNKNOWN'
  ],

  [
    'Ambiguous rules',
    ()=>assessDosage(
      [dose],
      [rule,{...rule,id:'other'}],
      context
    ).status,
    'UNKNOWN'
  ],

  [
    'Population condition unsupported',
    ()=>assessDosage(
      [dose],
      [{...rule,population:'specific'}],
      context
    ).status,
    'UNKNOWN'
  ],

  [
    'Age outside rule',
    ()=>assessDosage(
      [dose],
      [{...rule,minAgeYears:40}],
      context
    ).status,
    'UNKNOWN'
  ],

  [
    'Age is missing',
    ()=>assessDosage(
      [dose],
      [{...rule,minAgeYears:18}],
      {...context,ageYears:null}
    ).status,
    'UNKNOWN'
  ],

  [
    'Missing frequency',
    ()=>assessDosage(
      [{...dose,frequencyPerDay:''}],
      [rule],context
    ).status,
    'UNKNOWN'
  ],

  [
    'Incompatible units',
    ()=>assessDosage(
      [dose],
      [{...rule,doseUnit:'ml'}],
      context
    ).status,
    'UNKNOWN'
  ],

  [
    'Missing daily limit',
    ()=>assessDosage(
      [dose],
      [{...rule,maxDailyDose:null}],
      context
    ).status,
    'UNKNOWN'
  ],

  [
    'Within limit is not overall green',
    ()=>assessDosage(
      [dose],[rule],context
    ).level,
    null
  ]
];

cases.forEach(
  ([name,fn,expected],index)=>{

    test(
      `UT-DOSE-ASSESS-${index+1} | ${name}`,
      ()=>assert.equal(fn(),expected)
    );
  }
);
