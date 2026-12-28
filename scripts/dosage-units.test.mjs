import test from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeUnit,
  convertUnit,
  calculateDailyDose
} from '../src/lib/backend/dosage-units.mjs';

const base={
  verified:true,
  strengthValue:100,
  strengthUnit:'mg',
  dosePerIntake:2,
  doseUnit:'tablet',
  frequencyPerDay:3,
  basis:'PER_UNIT',
  basisUnit:'tablet'
};

const cases=[
  ['Normalize mg',()=>normalizeUnit(' MG '),'mg'],
  ['Normalize mcg',()=>normalizeUnit('ug'),'mcg'],
  ['Normalize mL',()=>normalizeUnit('mL'),'ml'],
  ['Unknown unit',()=>normalizeUnit('unknown'),null],
  ['Gram to mg',()=>convertUnit(1,'g','mg'),1000],
  ['mg to gram',()=>convertUnit(500,'mg','g'),0.5],
  ['mcg to mg',()=>convertUnit(1000,'mcg','mg'),1],
  ['L to mL',()=>convertUnit(1,'L','mL'),1000],
  ['mL to L',()=>convertUnit(500,'mL','L'),0.5],
  ['Reject mass to volume',()=>convertUnit(1,'mg','ml'),null],
  ['Reject IU to mass',()=>convertUnit(1,'IU','mg'),null],
  ['Preserve IU',()=>convertUnit(10,'IU','IU'),10],
  ['Reject zero',()=>convertUnit(0,'mg','g'),null],
  ['Reject negative',()=>convertUnit(-1,'mg','g'),null],
  ['Reject NaN',()=>convertUnit(NaN,'mg','g'),null],
  ['Reject infinity',()=>convertUnit(Infinity,'mg','g'),null],
  ['Reject hexadecimal input',()=>convertUnit('0x10','mg','g'),null],
  ['Daily dose arithmetic',()=>calculateDailyDose(base).value,600],
  ['Unverified data',()=>calculateDailyDose({...base,verified:false}).status,'UNKNOWN'],
  ['Missing frequency',()=>calculateDailyDose({...base,frequencyPerDay:null}).status,'UNKNOWN'],
  ['Missing strength',()=>calculateDailyDose({...base,strengthValue:null}).status,'UNKNOWN'],
  ['Invalid intake',()=>calculateDailyDose({...base,dosePerIntake:0}).status,'UNKNOWN'],
  ['Incompatible unit',()=>calculateDailyDose({...base,doseUnit:'ml'}).status,'UNKNOWN'],
  ['Unknown basis',()=>calculateDailyDose({...base,basis:'UNKNOWN'}).status,'UNKNOWN'],
  ['Indeterminate schedule',()=>calculateDailyDose({...base,scheduleIndeterminate:true}).status,'UNKNOWN'],
  ['Missing input',()=>calculateDailyDose(null).status,'UNKNOWN']
];

cases.forEach(([name,fn,expected],i)=>{

  test('UT-DOSE-'+String(i+1).padStart(3,'0')+' | '+name,()=>{

    assert.equal(fn(),expected);
  });
});

test('UT-DOSE-027 | Concentration arithmetic',()=>{

  const result=calculateDailyDose({
    verified:true,
    strengthValue:100,
    strengthUnit:'mg',
    denominatorValue:5,
    denominatorUnit:'ml',
    dosePerIntake:10,
    doseUnit:'ml',
    frequencyPerDay:2,
    basis:'CONCENTRATION'
  });

  assert.equal(result.value,400);
  assert.equal(result.unit,'mg');
});

test('UT-DOSE-028 | Invalid concentration denominator',()=>{

  const result=calculateDailyDose({
    ...base,
    basis:'CONCENTRATION',
    denominatorValue:0,
    denominatorUnit:'ml'
  });

  assert.equal(result.status,'UNKNOWN');
});

test('UT-DOSE-029 | Quantity is not daily dose',()=>{

  const result=calculateDailyDose({
    ...base,
    quantity:999
  });

  assert.equal(result.value,600);
});

test('UT-DOSE-030 | Contradictory strength basis',()=>{

  const result=calculateDailyDose({
    ...base,
    denominatorValue:5,
    denominatorUnit:'ml'
  });

  assert.equal(result.status,'UNKNOWN');
});

test('UT-DOSE-031 | Decimal string inputs from Prisma Decimal.toString()',()=>{

  assert.equal(convertUnit('500','mg','g'),0.5);
  assert.equal(convertUnit('1.5','g','mg'),1500);
  const result=calculateDailyDose({
    ...base,
    strengthValue:'500',
    dosePerIntake:'1',
    frequencyPerDay:'3'
  });
  assert.equal(result.status,'CALCULATED');
  assert.equal(result.value,1500);
  assert.equal(result.unit,'mg');
});
