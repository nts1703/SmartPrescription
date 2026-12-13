import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeProfileRelation, isValidProfileName, profileSchema, todayInVietnamYmd, isValidBirthDate } from '../src/lib/backend/prescriptions';
import { buildFuzzyCatalogEntry, rankFuzzyCatalogEntries } from '../src/lib/backend/catalog';
import { limit } from '../src/lib/backend/password';
import { ApiError } from '../src/lib/backend/http';

test('relation rejects inherited property names', () => {
  for (const input of ['constructor','__proto__','toString','111']) {
    assert.equal(normalizeProfileRelation(input), null);
    assert.equal(profileSchema.safeParse({name:'Test',relation:input}).success,false);
  }
});
test('NFC Vietnamese names and relation', () => {
  const name = 'Nguyễn Văn An';
  assert.equal(isValidProfileName(name.normalize('NFD')),true);
  const parsed = profileSchema.parse({name:name.normalize('NFD'), relation:'Bản thân'.normalize('NFD')});
  assert.equal(parsed.name,name); assert.equal(parsed.relation,'SELF');
});
test('Vietnam date boundary and future birth', () => {
  assert.equal(todayInVietnamYmd(new Date('2026-12-12T16:59:59Z')), '2026-12-12');
  assert.equal(todayInVietnamYmd(new Date('2026-12-12T17:00:00Z')), '2026-12-13');
  assert.equal(isValidBirthDate('2026-12-14','2026-12-13'),false);
  assert.equal(isValidBirthDate('2024-02-29','2026-12-13'),true);
  assert.equal(isValidBirthDate('2025-02-29','2026-12-13'),false);
});
const entries = ['Augmentin','Efferalgan','Halixol','Aerius','Vitamin B12'].map((name,i)=>buildFuzzyCatalogEntry({id:String(i),name,dosageForm:null,manufacturer:null}));
test('manual search tolerates leading OCR punctuation', () => {
  for (const [query,id] of [['..Augmentin','0'],['„ Efferalgan','1'],['„ Halixol','2'],['. Aerius','3'],['. Vitamin B12','4']]) {
    assert.equal(rankFuzzyCatalogEntries(query,entries)[0]?.id,id);
  }
});
test('manual fuzzy rejects punctuation-only and numeric-only input',()=>{
  assert.deepEqual(rankFuzzyCatalogEntries('...„',entries),[]);
  assert.deepEqual(rankFuzzyCatalogEntries('1234',entries),[]);
});
test('rate limiter preserves code and status',()=>{
  const key='round1-regression:'+Date.now(); limit(key,1,60000);
  assert.throws(()=>limit(key,1,60000),(e:unknown)=>e instanceof ApiError && e.status===429 && e.code==='RATE_LIMIT');
});
