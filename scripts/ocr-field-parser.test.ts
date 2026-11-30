import test from 'node:test';
import assert from 'node:assert/strict';

import {
  parseOcrFields
} from '../src/lib/backend/ocr-field-parser';

const cases:Array<[
  string,
  ()=>unknown,
  unknown
]>=[

  ['Strength',
    ()=>parseOcrFields(
      'Synthetic 500 mg'
    ).strengthText.value,
    '500 mg'],

  ['Concentration',
    ()=>parseOcrFields(
      'Synthetic 5mg/ml'
    ).strengthText.value,
    '5mg/ml'],

  ['Missing strength',
    ()=>parseOcrFields(
      'Synthetic'
    ).strengthText.value,
    null],

  ['Explicit quantity',
    ()=>parseOcrFields(
      'S\u1ed1 l\u01b0\u1ee3ng: 20 vi\u00ean'
    ).quantity.value,
    20],

  ['Quantity unit',
    ()=>parseOcrFields(
      'SL: 20 vi\u00ean'
    ).quantityUnit.value,
    'vi\u00ean'],

  ['Quantity is not intake',
    ()=>parseOcrFields(
      'SL: 20 vi\u00ean'
    ).dosePerIntake.value,
    null],

  ['Explicit intake',
    ()=>parseOcrFields(
      'M\u1ed7i l\u1ea7n 2 vi\u00ean'
    ).dosePerIntake.value,
    2],

  ['Decimal intake',
    ()=>parseOcrFields(
      'M\u1ed7i l\u1ea7n 0,5 vi\u00ean'
    ).dosePerIntake.value,
    0.5],

  ['Intake unit',
    ()=>parseOcrFields(
      'M\u1ed7i l\u1ea7n 2 vi\u00ean'
    ).doseUnit.value,
    'vi\u00ean'],

  ['Daily frequency',
    ()=>parseOcrFields(
      '2 l\u1ea7n/ng\u00e0y'
    ).frequencyPerDay.value,
    2],

  ['As needed is indeterminate',
    ()=>parseOcrFields(
      '2 l\u1ea7n/ng\u00e0y khi c\u1ea7n'
    ).frequencyPerDay.value,
    null],

  ['No frequency inference',
    ()=>parseOcrFields(
      'S\u00e1ng t\u1ed1i'
    ).frequencyPerDay.value,
    null],

  ['Duration',
    ()=>parseOcrFields(
      'Trong 7 ng\u00e0y'
    ).durationDays.value,
    7],

  ['Explicit route',
    ()=>parseOcrFields(
      '\u0110\u01b0\u1eddng d\u00f9ng: u\u1ed1ng'
    ).route.value,
    'u\u1ed1ng'],

  ['Ambiguous strengths',
    ()=>parseOcrFields(
      '100mg + 200mg'
    ).strengthText.value,
    null],

  ['Keep original text',
    ()=>parseOcrFields(
      '  Synthetic text  '
    ).rawText,
    '  Synthetic text  '],

  ['Do not fabricate confidence',
    ()=>parseOcrFields(
      'Synthetic 500mg'
    ).strengthText.confidence,
    null],

  ['Require human review',
    ()=>parseOcrFields(
      'Synthetic 500mg'
    ).requiresReview,
    true],

  ['Conflicting quantities',
    ()=>parseOcrFields(
      'SL: 10 vi\u00ean; SL: 20 vi\u00ean'
    ).quantity.value,
    null],

  ['Explicit usage text',
    ()=>parseOcrFields(
      'C\u00e1ch d\u00f9ng: Theo \u0111\u01a1n'
    ).usageText.value,
    'Theo \u0111\u01a1n']
];

cases.forEach(
  ([name,fn,expected],index)=>{

    test(
      `UT-FIELD-${index+1} | ${name}`,
      ()=>assert.equal(fn(),expected)
    );
  }
);
