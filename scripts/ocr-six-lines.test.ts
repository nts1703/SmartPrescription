import test from 'node:test';
import assert from 'node:assert/strict';
import { candidateLines, extractObservedDrugName, parseCandidateOcrFields,
    resolveObservedSearchName } from '../src/lib/backend/ocr';
import { parseOcrFields } from '../src/lib/backend/ocr-field-parser';

const schedule = 'Sáng: 1 Chiều: | Tối \\';
const row = '4, [KDNT] DexlanzoMR 30 (Dexlansoprazol 30 mg) x 10 ngày = 20 Viên';

test('Six numbered drugs stay separate and keep evidence', () => {
    const rows = candidateLines(['1. Alpha', '2) Beta', '3. Gamma', row,
        schedule, '5,, Delta', '6; Epsilon'].join('\n'));
    assert.equal(rows.length, 6);
    assert.ok(rows.every(r => r.numbered));
    assert.equal(rows[3].raw, row);
    assert.deepEqual(rows[3].continuationLines, [schedule]);
    assert.deepEqual(rows[4].continuationLines, []);
    const fields = parseCandidateOcrFields(rows[3]);
    assert.equal(fields.frequencyPerDay.value, 3);
    assert.equal(fields.rawText, row + '\n' + schedule);
    assert.equal(fields.dosePerIntake.value, null);
    assert.equal(fields.requiresReview, true);
});
test('Index punctuation is distinct from a decimal separator', () => {
    assert.equal(candidateLines('4, Alpha\n5,Beta\n6, Gamma').length, 3);
    assert.equal(candidateLines('4, Ghi chú\n5; Tuổi').length, 0);
    assert.equal(candidateLines('0,5 mg')[0]?.numbered ?? false, false);
    assert.equal(candidateLines('4,5 ngày').length, 0);
});
test('Search text drops annotations without losing product numbers', () => {
    assert.equal(extractObservedDrugName(row), 'DexlanzoMR 30');
    assert.equal(resolveObservedSearchName(row, 'dexlanzomr 30'), 'DexlanzoMR 30');
    assert.equal(extractObservedDrugName('[KDNT] 5; Alpha (Beta) 30 × 10 ngày = 20 viên'), 'Alpha 30');
    assert.equal(extractObservedDrugName('6, Alpha (XR) 30'), 'Alpha (XR) 30');
});
test('OCR strokes suggest a count only, pending review', () => {
    const f = parseOcrFields(schedule);
    assert.equal(f.frequencyPerDay.value, 3);
    assert.equal(f.frequencyPerDay.raw, schedule);
    assert.equal(f.frequencyPerDay.requiresReview,true);
    assert.equal(f.frequencyPerDay.confidence,null);
    assert.equal(f.indeterminateSchedule,true);
    assert.equal(f.dosePerIntake.value,null);
    assert.equal(f.doseUnit.value,null);
    assert.equal(parseOcrFields('Sáng: 1 Trưa: 0 Tối: |').frequencyPerDay.value,2);
});
test('Do not guess from ambiguous, conflicting or incomplete rows', () => {
    for (const s of ['Sáng: | Tối: \\', 'Sáng: 1 Sáng: |', 'Sáng: 1 Tối | 2',
        'Sáng: 1 Chiều: | Tối:', 'Sáng: 2 Tối: |', 'Sáng: 1 | Tối: 1',
        'khi cần\n'+schedule, 'Ngày 2 lần\n'+schedule, 'Sáng 1\n'+schedule]){
        assert.equal(parseOcrFields(s).frequencyPerDay.value,null,s);
    }
});

test('Noisy printed suffix is removed from the search copy only', () => {
    const noisy = '4,, [KDNT] DexlanzoMR 30 (Dexlansoprazol 30 mg) x 10 ngay = 20 Vién';
    const [line] = candidateLines(noisy);
    assert.equal(resolveObservedSearchName(line.clean, null, 'CLEAN'), 'DexlanzoMR 30');
    assert.equal(line.raw, noisy);
    assert.equal(parseCandidateOcrFields(line).strengthText.value, '30 mg');
    assert.equal(extractObservedDrugName('1. Alpha XR 30 x 10'), 'Alpha XR 30 x 10');
});

test('Noisy time labels keep raw evidence and suggest only a count', () => {
    for (const schedule of ['Sang: 1 Chiéu: | Tối: \\', 'Sang: 1 Chieu: | Toi: \\']) {
        const [line] = candidateLines('6, MauZeta 60mg x 10 ngay = 20 Vién\n' + schedule);
        const fields = parseCandidateOcrFields(line);
        assert.equal(fields.frequencyPerDay.value, 3);
        assert.equal(fields.frequencyPerDay.raw, schedule);
        assert.equal(fields.dosePerIntake.value, null);
        assert.equal(fields.doseUnit.value, null);
        assert.equal(fields.indeterminateSchedule, true);
        assert.equal(fields.requiresReview, true);
    }
});

test('Noisy duplicate, conditional and conflicting time labels stay unresolved', () => {
    for (const sample of ['Sang: 1 Sáng: |', 'Khi can\nSang: 1 Chiéu: |',
        'Sang: | Toi: |', 'Sang: 1 Chiéu: | Toi:', 'Sang: 1 Toi: | 2']) {
        assert.equal(parseOcrFields(sample).frequencyPerDay.value, null, sample);
    }
});
