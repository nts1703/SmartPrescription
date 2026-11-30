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
