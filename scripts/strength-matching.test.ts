import test from 'node:test';
import assert from 'node:assert/strict';

import {
  compareStrength,
  parseSimpleStrength,
  filterStrengthCandidates
} from '../src/lib/backend/strength-matching';

const cases=[
  ['Equal strength',
    '500mg','500mg','COMPATIBLE'],

  ['Gram conversion',
    '0.5g','500mg','COMPATIBLE'],

  ['Decimal comma',
    '0,5g','500mg','COMPATIBLE'],

  ['Microgram conversion',
    '500mcg','0.5mg','COMPATIBLE'],

  ['Different strength',
    '250mg','500mg','INCOMPATIBLE'],

  ['Missing observed strength',
    null,'500mg','UNKNOWN'],

  ['Missing catalog strength',
    '500mg',null,'UNKNOWN'],

  ['Mass versus volume',
    '5mg','5ml','UNKNOWN'],

  ['IU versus mass',
    '500IU','500mg','UNKNOWN'],

  ['Concentration not inferred',
    '5mg/ml','5mg','UNKNOWN'],

  ['Combination not inferred',
    '500mg + 100mg','500mg','UNKNOWN'],

  ['Negative strength',
    '-500mg','500mg','UNKNOWN'],

  ['Zero strength',
    '0mg','500mg','UNKNOWN'],

  ['Unsupported strength unit',
    '5%','5mg','UNKNOWN'],

  ['Case insensitive unit',
    '500MG','500mg','COMPATIBLE'],

  ['Microgram symbol',
    '500\u00b5g','0.5mg','COMPATIBLE']

] as const;

cases.forEach(
  ([name,a,b,expected],index)=>{

    test(
      `UT-STRENGTH-${index+1} | ${name}`,
      ()=>assert.equal(
        compareStrength(a,b),
        expected
      )
    );
  }
);

test('UT-STRENGTH-17 | Parse numeric value',()=>{

  assert.deepEqual(
    parseSimpleStrength('500 mg'),
    {value:500,unit:'mg'}
  );
});

test('UT-STRENGTH-18 | Remove conflicting candidate',()=>{

  const result=filterStrengthCandidates(
    '500mg',
    [
      {id:'a',strengthText:'500mg'},
      {id:'b',strengthText:'250mg'}
    ]
  );

  assert.deepEqual(
    result.map(row=>row.id),
    ['a']
  );
});

test('UT-STRENGTH-19 | Preserve unknown candidates',()=>{

  const result=filterStrengthCandidates(
    '500mg',
    [
      {id:'a',strengthText:null},
      {id:'b',strengthText:'500mg'}
    ]
  );

  assert.equal(result.length,2);
});

test('UT-STRENGTH-20 | No invented strength',()=>{

  const result=filterStrengthCandidates(
    null,
    [{id:'a',strengthText:'500mg'}]
  );

  assert.equal(
    result[0].strengthComparison,
    'UNKNOWN'
  );
});

import { combinationEvidence } from '../src/lib/backend/strength-matching';
for(const [a,b,expected] of [
 ['100 UI','100 IU','COMPATIBLE'],
 ['0.5 g + 65mg','500mg/65000mcg','COMPATIBLE'],
 ['500mg/65mg','500mg + 60mg','INCOMPATIBLE'],
 ['500mg/65mg','65mg + 500mg','UNKNOWN'],
 ['5mg/5ml','5mg/1ml','UNKNOWN'],
 ['500mg/65mg','500mg','UNKNOWN'],
 ['500mg/65mg/2mg','500mg/65mg','UNKNOWN']
]) test('Pair '+a+' vs '+b,()=>assert.equal(compareStrength(a,b),expected));
test('Keep explicit pair only',()=>{
 assert.equal(combinationEvidence('Synthetic 500mg/65mg'),'500mg/65mg');
 assert.equal(combinationEvidence('Synthetic 500mg/65mg + 2mg'),null);
 assert.equal(combinationEvidence('Synthetic 125mg/5ml'),null);
});
test('Zero component is unknown',()=>assert.equal(compareStrength('0mg+5mg','5mg+5mg'),'UNKNOWN'));
