import {compareStrength} from '../src/lib/backend/strength-matching';
import test from 'node:test';
import assert from 'node:assert/strict';
import {candidateLines,extractObservedDrugName,parseCandidateOcrFields} from '../src/lib/backend/ocr';

const header = "ST. 'Tên thuốc/hàm lượng ĐVT Số lượng";
const input = [
  '(BHYT (80%) - QL4) ⁄', 'Đối tượng: BHYT (80%) - QL4', header,
  '1 ÏAlpha(dưới dạng Thành phần A) Viên 30',
  '1 400.000 UI (Alpha (dưới dạng Thành',
  '', 'phần A)', 'Uống , Sáng 2 Viên , Trica 2 Viên , Chiều 2 Viên -',
  '2 | Beta (thành phần B) 500mg (Mẫu B Vién 10',
  '500)', 'Uống , Sáng 1 Viên , Chiểu 1 Viên -', 'Cộng khoản: 2'
].join('\n');

test('Two products, no insurance or repeated strength row',()=>{
  const rows=candidateLines(input);
  assert.equal(rows.length,2);
  assert.deepEqual(rows.map(r=>r.lineNumber),[4,9]);
  assert.deepEqual(rows.map(r=>extractObservedDrugName(r.clean,'CLEAN')),['Alpha','Beta']);
  const [a,b]=rows.map(parseCandidateOcrFields);
  assert.equal(a.strengthText.value,'400.000 UI');
  assert.equal(b.strengthText.value,'500mg');
  assert.match(a.rawText,/phần A\)/u);
  assert.match(b.rawText,/500\)/u);
  assert.deepEqual([a.quantity.value,b.quantity.value],[30,10]);
  for(const f of [a,b]){
    assert.equal(f.quantityUnit.value,'viên');
    assert.equal(f.route.value,'uống');
    assert.equal(f.frequencyPerDay.value,null);
    assert.equal(f.dosePerIntake.value,null);
    assert.equal(f.indeterminateSchedule,true);
    assert.equal(f.requiresReview,true);
    assert.match(f.usageText.value??'',/^Uống/u);
  }
});
test('Insurance filter does not discard product percentages',()=>{
  const rows=candidateLines('BHYT (80%)\n1. Alpha 0,9%\n2. Beta 80%');
  assert.deepEqual(rows.map(x=>x.clean),['Alpha 0,9%','Beta 80%']);
});
test('No quantity inference outside a labelled table or across a footer',()=>{
  for(const text of ['1 Alpha Viên 12',header+'\nCộng khoản: 1\n1 Alpha Viên 12']){
    assert.equal(parseCandidateOcrFields(candidateLines(text)[0]).quantity.value,null);
  }
});
test('A new number or unrelated product is never attached as strength',()=>{
  for(const line of ['2 500 mg (Alpha)', '1 500 mg (Beta)', '1 500 mg (Alphabeta)']){
    assert.equal(candidateLines(header+'\n1 Alpha Viên 30\n'+line).length,2);
  }
});
test('Conflicting quantities remain unset',()=>{
  const [row]=candidateLines(header+'\n1 Alpha Viên 30\nSL 12 viên');
  assert.equal(parseCandidateOcrFields(row).quantity.value,null);
});

test('Grouped IU digits are not a verified decimal match',()=>{
  assert.equal(compareStrength('400.000 UI','400 UI'),'UNKNOWN');
  assert.equal(compareStrength('400,000 IU','400000 IU'),'UNKNOWN');
  assert.equal(compareStrength('400 UI','400 IU'),'COMPATIBLE');
});

test('Unnumbered strength with matching name stays in the preceding table row', () => {
  const rows = candidateLines([header, '1 MauAlpha (hoạt chất giả lập A) Viên 30',
    '400.000 UI (MauAlpha)', '2 MauBeta (hoạt chất giả lập B) 500mg Viên 10'].join('\n'));
  assert.equal(rows.length, 2);
  const [a,b] = rows.map(parseCandidateOcrFields);
  assert.equal(a.strengthText.value, '400.000 UI');
  assert.equal(b.strengthText.value, '500mg');
  assert.deepEqual([a.quantity.value,b.quantity.value],[30,10]);
  assert.equal(a.requiresReview, true);
});

test('Do not join bare strengths across a boundary, name mismatch or existing strength', () => {
  for (const [before,after] of [
    ['1 Alpha Viên 30','500 mg (Beta)'],
    ['1 Alpha Viên 30','500 mg (Alpha XR)'],
    ['1 Alpha Viên 30','500 mg (Alpha) Viên 10'],
    ['1 Alpha 20 mg Viên 30','500 mg (Alpha)'],
    ['1 Alpha20mg Viên 30','500 mg (Alpha)'],
    ['1 Alpha Viên 30','Cộng khoản: 1\n500 mg (Alpha)'],
    ['1 Alpha Viên 30','\n500 mg (Alpha)']
  ]) {
    const [first] = candidateLines([header,before,after].join('\n'));
    assert.deepEqual(first.continuationLines, [], after);
  }
});

test('A single OCR blank retains explicit usage under each table item for review', () => {
  const rows = candidateLines(input.replaceAll('\nUống', '\n\nUống'));
  assert.equal(rows.length, 2);
  const fields = rows.map(parseCandidateOcrFields);
  assert.match(fields[0].usageText.value ?? '', /Trica/u);
  assert.match(fields[1].usageText.value ?? '', /Chiểu/u);
  for (const f of fields) {
    assert.equal(f.route.value, 'uống');
    assert.equal(f.dosePerIntake.value, null);
    assert.equal(f.frequencyPerDay.value, null);
    assert.equal(f.requiresReview, true);
  }
});

test('A blank never links an instruction outside its table context', () => {
  const usage = 'Uống , Sáng 1 viên';
  for (const prefix of ['1 Alpha Viên 30',header+'\n1 Alpha Viên 30\n',
    header+'\n1 Alpha Viên 30\nGhi chú',header+'\n1 Alpha Viên 30\nCộng khoản: 1']) {
    const [first] = candidateLines(prefix+'\n\n'+usage);
    assert.deepEqual(first.continuationLines, []);
  }
});
