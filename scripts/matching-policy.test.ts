import test from 'node:test';
import assert from 'node:assert/strict';

import {
  selectTopCandidates
} from '../src/lib/backend/matching-policy';

const a = {id:'a',score:1};
const b = {id:'b',score:0.9};
const c = {id:'c',score:0.8};
const d = {id:'d',score:0.7};

const cases = [

  {
    name:'Empty input',
    input:[],
    expected:[]
  },

  {
    name:'Single candidate',
    input:[a],
    expected:[a]
  },

  {
    name:'Maximum three candidates',
    input:[a,b,c,d],
    expected:[a,b,c]
  },

  {
    name:'Sort by score',
    input:[d,c,b,a],
    expected:[a,b,c]
  },

  {
    name:'Remove duplicate IDs',
    input:[a,a,b,c],
    expected:[a,b,c]
  },

  {
    name:'Retain highest duplicate score',
    input:[
      {id:'a',score:0.5},
      a,b,c
    ],
    expected:[a,b,c]
  },

  {
    name:'Reject negative score',
    input:[a,{id:'x',score:-1}],
    expected:[a]
  },

  {
    name:'Reject score above one',
    input:[a,{id:'x',score:1.1}],
    expected:[a]
  },

  {
    name:'Reject NaN',
    input:[a,{id:'x',score:NaN}],
    expected:[a]
  },

  {
    name:'Reject infinity',
    input:[
      a,
      {id:'x',score:Infinity}
    ],
    expected:[a]
  },

  {
    name:'Reject empty identity',
    input:[a,{id:'',score:1}],
    expected:[a]
  },

  {
    name:'Reject blank identity',
    input:[a,{id:' ',score:1}],
    expected:[a]
  },

  {
    name:'Deterministic tie order',
    input:[
      {id:'z',score:1},
      a,
      {id:'m',score:1}
    ],
    expected:[
      a,
      {id:'m',score:1},
      {id:'z',score:1}
    ]
  }
];

cases.forEach(({name,input,expected},index)=>{

  test(
    `UT-MATCH-${String(index+1).padStart(3,'0')} | ${name}`,
    ()=>assert.deepEqual(
      selectTopCandidates(input),
      expected
    )
  );
});

test('UT-MATCH-014 | Preserve product metadata',()=>{

  const product={
    id:'drug-test',
    score:1,
    name:'Synthetic product',
    strengthText:'100 mg'
  };

  assert.deepEqual(
    selectTopCandidates([product]),
    [product]
  );
});

test('UT-MATCH-015 | Input is not mutated',()=>{

  const input=[c,a,b];

  const before=[...input];

  selectTopCandidates(input);

  assert.deepEqual(input,before);
});

test('UT-MATCH-016 | Keep distinct products',()=>{

  const first={
    id:'drug-1',
    score:1,
    name:'Same name',
    strengthText:'100 mg'
  };

  const second={
    id:'drug-2',
    score:1,
    name:'Same name',
    strengthText:'200 mg'
  };

  assert.equal(
    selectTopCandidates([first,second]).length,
    2
  );
});

import { ReviewNames } from '../src/lib/backend/ocr-alias';
import { adaptiveFallback } from '../src/lib/backend/adaptive-fallback';
const sample={id:'test',name:'Sample',registrationNumber:null,strengthText:'100mg'};
function names(status='VERIFIED',version='v1',count=1){
  const index=new ReviewNames();
  const link={mappingStatus:status,ingredient:{name:'Sample Ingredient',dataVersionId:version,
    aliases:[{alias:'Verified Alias',isVerified:true},{alias:'Unverified Alias',isVerified:false}]}};
  index.add(sample,{aliases:[{alias:'Tên phụ'},{alias:'Tên phụ'}],
    ingredients:Array.from({length:count},()=>link)},'v1');
  return index;
}
test('Drug aliases are exact, deduplicated and unconfirmed',()=>{
  const hits=names().lookup('  TÊN  PHỤ ');
  assert.equal(hits.length,1);
  assert.equal(hits[0].isConfirmed,false);
  assert.equal(hits[0].requiresReview,true);
  assert.equal(names().lookup('Ten phu').length,0);
});
test('Verified single ingredient and alias',()=>{
  assert.equal(names().lookup('Sample Ingredient')[0].source,'INGREDIENT');
  assert.equal(names().lookup('Verified Alias')[0].source,'INGREDIENT_ALIAS');
});
test('Unverified alias is not suggested',()=>assert.deepEqual(names().lookup('Unverified Alias'),[]));
test('Unreviewed link is not used',()=>assert.deepEqual(names('NEEDS_REVIEW').lookup('Sample Ingredient'),[]));
test('No cross-version ingredients',()=>assert.deepEqual(names('VERIFIED','v2').lookup('Verified Alias'),[]));
test('No single ingredient shortcut for combinations',()=>assert.deepEqual(names('VERIFIED','v1',2).lookup('Verified Alias'),[]));
test('Compatible strength does not verify fuzzy matches',()=>{
 const r=adaptiveFallback([{id:'test',matchMethod:'HYBRID_V541',score:0.99,strengthComparison:'COMPATIBLE'}]);
 assert.equal(r.candidates.length,0);
 assert.equal(r.isConfirmed,false);
});
