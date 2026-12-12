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
// V544 - Evidence and safety regression tests

test('UT-FIELD-21 | Missing frequency evidence', () => {
  const result = parseOcrFields('Synthetic A');

  assert.equal(result.frequencyPerDay.raw, null);
  assert.equal(result.frequencyPerDay.value, null);
});

test('UT-FIELD-22 | Empty OCR input', () => {
  const result = parseOcrFields('');

  assert.equal(result.rawText, '');
  assert.equal(result.strengthText.value, null);
  assert.equal(result.quantity.value, null);
  assert.equal(result.requiresReview, true);
});

test('UT-FIELD-23 | Preserve noisy OCR text', () => {
  const raw = 'Synthetic A Sung, | OCR noise';
  const result = parseOcrFields(raw);

  assert.equal(result.rawText, raw);
  assert.equal(result.strengthText.value, null);
});

test('UT-FIELD-24 | Unknown field confidence', () => {
  const result = parseOcrFields('Synthetic A');

  assert.equal(result.frequencyPerDay.confidence, null);
  assert.equal(result.quantity.confidence, null);
  assert.equal(result.route.confidence, null);
});

test('UT-FIELD-25 | Require field-level review', () => {
  const result = parseOcrFields('Synthetic A');

  assert.equal(result.strengthText.requiresReview, true);
  assert.equal(result.frequencyPerDay.requiresReview, true);
  assert.equal(result.quantity.requiresReview, true);
  assert.equal(result.route.requiresReview, true);
});

test('UT-FIELD-26 | Preserve multiline evidence', () => {
  const raw = 'Synthetic A\nAdditional OCR text';
  const result = parseOcrFields(raw);

  assert.equal(result.rawText, raw);
  assert.equal(result.requiresReview, true);
});

test('UT-FIELD-27 | Do not infer missing values', () => {
  const result = parseOcrFields('Synthetic B12');

  assert.equal(result.strengthText.value, null);
  assert.equal(result.dosePerIntake.value, null);
  assert.equal(result.frequencyPerDay.value, null);
  assert.equal(result.durationDays.value, null);
  assert.equal(result.quantity.value, null);
});

// V5476 - Structured field regression tests

test('UT-FIELD-28 | Reject unit for zero quantity', () => {
  const result = parseOcrFields('Synthetic A; SL: 0 chai');

  assert.equal(result.quantity.value, null);
  assert.equal(result.quantityUnit.value, null);
  assert.equal(result.requiresReview, true);
});

test('UT-FIELD-29 | Reject negative quantity', () => {
  const result = parseOcrFields('Synthetic B; SL: -5 chai');

  assert.equal(result.quantity.value, null);
  assert.equal(result.quantityUnit.value, null);
});

test('UT-FIELD-30 | Quantity volume is not strength', () => {
  const result = parseOcrFields('Synthetic C; SL: 123 ml');

  assert.equal(result.strengthText.value, null);
  assert.equal(result.quantity.value, 123);
  assert.equal(result.quantityUnit.value, 'ml');
});

test('UT-FIELD-31 | Preserve original quantity evidence', () => {
  const raw = 'Synthetic D; SL: 123 ml';
  const result = parseOcrFields(raw);

  assert.equal(result.rawText, raw);
  assert.equal(result.quantity.raw, 'SL: 123 ml');
  assert.equal(result.quantity.confidence, null);
  assert.equal(result.quantity.requiresReview, true);
});

test('UT-FIELD-32 | Conflicting quantity spans', () => {
  const result = parseOcrFields(
    'Synthetic E; SL: 100 ml; SL: 200 ml'
  );

  assert.equal(result.strengthText.value, null);
  assert.equal(result.quantity.value, null);
  assert.equal(result.quantityUnit.value, null);
});
