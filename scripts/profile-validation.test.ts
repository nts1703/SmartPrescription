import test from 'node:test';
import assert from 'node:assert/strict';

import {
  profileSchema,
  isValidBirthDate,
  isValidProfileName,
  normalizeProfileRelation,
  todayInVietnamYmd
} from '../src/lib/backend/prescriptions';
import {
  updateProfileSchema,
  summarizeRiskLevels,
  assertProfileCanBeDeleted,
  getProfile,
  listProfiles
} from '../src/lib/backend/profile-management';

test('UT-PROFILE-001 | Accept valid Vietnamese profile with canonical relation and past birthDate', () => {
  const parsed = profileSchema.parse({
    name: 'Nguyễn Thị Bích-Ngọc',
    relation: 'PARENT',
    birthDate: '1965-08-20'
  });
  assert.equal(parsed.name, 'Nguyễn Thị Bích-Ngọc');
  assert.equal(parsed.relation, 'PARENT');
  assert.equal(parsed.birthDate, '1965-08-20');
});

test('UT-PROFILE-002 | Normalize Vietnamese relation aliases to canonical enum', () => {
  assert.equal(normalizeProfileRelation('Bản thân'), 'SELF');
  assert.equal(normalizeProfileRelation('  Mẹ  '), 'PARENT');
  assert.equal(normalizeProfileRelation('Con gái'), 'CHILD');
  assert.equal(normalizeProfileRelation('Vợ'), 'SPOUSE');
  assert.equal(normalizeProfileRelation('Anh/Chị/Em'), 'SIBLING');
  assert.equal(normalizeProfileRelation('Khác'), 'OTHER');

  const parsed = profileSchema.parse({
    name: 'Trần Văn Nam',
    relation: 'Bản thân',
    birthDate: null
  });
  assert.equal(parsed.relation, 'SELF');
});

test('UT-PROFILE-003 | Reject invalid numeric/junk relation such as 111 (BUG-13)', () => {
  assert.equal(normalizeProfileRelation('111'), null);
  assert.equal(
    profileSchema.safeParse({
      name: 'Trần Văn Nam',
      relation: '111'
    }).success,
    false
  );
  assert.equal(
    updateProfileSchema.safeParse({
      relation: '111'
    }).success,
    false
  );
});

test('UT-PROFILE-004 | Reject invalid profile names without letters or with digits/symbols (BUG-13)', () => {
  assert.equal(isValidProfileName('111'), false);
  assert.equal(isValidProfileName('---'), false);
  assert.equal(isValidProfileName('Lê Văn 123'), false);
  assert.equal(isValidProfileName("O'Connor"), true);
  assert.equal(
    profileSchema.safeParse({
      name: '111',
      relation: 'SELF'
    }).success,
    false
  );
});

test('UT-PROFILE-005 | Reject future birthDate and pre-1900 birthDate (BUG-12)', () => {
  assert.equal(isValidBirthDate('2026-12-12', '2026-12-12'), true);
  assert.equal(isValidBirthDate('2026-12-13', '2026-12-12'), false);
  assert.equal(isValidBirthDate('1899-12-31', '2026-12-12'), false);
  assert.equal(isValidBirthDate('1900-01-01', '2026-12-12'), true);
  assert.equal(isValidBirthDate('2023-02-29', '2026-12-12'), false);

  const today = todayInVietnamYmd();
  const futureDate = new Date(today + 'T00:00:00.000Z');
  futureDate.setUTCDate(futureDate.getUTCDate() + 1);
  const tomorrowYmd = futureDate.toISOString().slice(0, 10);

  assert.equal(
    profileSchema.safeParse({
      name: 'Phạm Minh Khoa',
      relation: 'CHILD',
      birthDate: tomorrowYmd
    }).success,
    false
  );
  assert.equal(
    updateProfileSchema.safeParse({
      birthDate: tomorrowYmd
    }).success,
    false
  );
});

test('UT-PROFILE-006 | Accept omitted or null optional relation and birthDate', () => {
  const parsed = profileSchema.parse({
    name: 'Đỗ Thu Hà',
    relation: null,
    birthDate: null
  });
  assert.equal(parsed.relation, null);
  assert.equal(parsed.birthDate, null);
});

test('UT-PROFILE-SUMMARY-001 | Use highest recent risk and return null without analysis', () => {
  assert.equal(summarizeRiskLevels(['GREEN','YELLOW','RED','UNKNOWN']),'RED');
  assert.equal(summarizeRiskLevels(['UNKNOWN','GREEN']),'GREEN');
  assert.equal(summarizeRiskLevels([]),null);
});

test('UT-PROFILE-DELETE-001 | Refuse deletion of the only profile or a profile with prescriptions', () => {
  assert.throws(()=>assertProfileCanBeDeleted(1,0),/duy nhất/);
  assert.throws(()=>assertProfileCanBeDeleted(2,1),/đang có đơn thuốc/);
  assert.doesNotThrow(()=>assertProfileCanBeDeleted(2,0));
});

test('UT-PROFILE-SUMMARY-002 | Return owned profile detail counts and latest-analysis alerts', async () => {
  const holder=globalThis as typeof globalThis & {smartPrescriptionBackendPrisma?:unknown};
  const previous=holder.smartPrescriptionBackendPrisma;
  holder.smartPrescriptionBackendPrisma={
    profile:{findFirst:async()=>({
      id:'profile-a',name:'Patient A',relation:'SELF',birthDate:null,
      prescriptions:[
        {id:'rx-a',analysisResults:[{id:'analysis-a',highestLevel:'YELLOW',createdAt:new Date('2026-01-02T00:00:00Z')}]},
        {id:'rx-b',analysisResults:[{id:'analysis-b',highestLevel:'RED',createdAt:new Date('2026-01-01T00:00:00Z')}]}
      ]
    })},
    prescriptionItem:{count:async()=>3},
    analysisAlert:{findMany:async()=>[{
      id:'alert-a',analysisResultId:'analysis-b',type:'INTERACTION',level:'RED',
      title:'Review needed',description:null,recommendation:null,createdAt:new Date('2026-01-01T00:01:00Z')
    }]}
  };
  try {
    const result=await getProfile('user-a','profile-a');
    assert.equal(result.prescriptionCount,2);
    assert.equal(result.activeMedicationCount,3);
    assert.equal(result.recentRiskLevel,'RED');
    assert.equal(result.recentAlerts[0]?.prescriptionId,'rx-b');
  } finally {
    if(previous===undefined) delete holder.smartPrescriptionBackendPrisma;
    else holder.smartPrescriptionBackendPrisma=previous;
  }
});

test('UT-PROFILE-SUMMARY-003 | Return list summaries with active-medication counts', async () => {
  const holder=globalThis as typeof globalThis & {smartPrescriptionBackendPrisma?:unknown};
  const previous=holder.smartPrescriptionBackendPrisma;
  holder.smartPrescriptionBackendPrisma={
    profile:{findMany:async()=>[{
      id:'profile-a',name:'Patient A',relation:'SELF',birthDate:null,
      _count:{prescriptions:2},
      prescriptions:[
        {analysisResults:[{id:'analysis-a',highestLevel:'GREEN',createdAt:new Date('2026-01-02T00:00:00Z')}]},
        {analysisResults:[]}
      ]
    }]},
    $queryRaw:async()=>[{profileId:'profile-a',count:BigInt(3)}]
  };
  try {
    const result=await listProfiles('user-a');
    assert.equal(result[0]?.prescriptionCount,2);
    assert.equal(result[0]?.activeMedicationCount,3);
    assert.equal(result[0]?.recentRiskLevel,'GREEN');
  } finally {
    if(previous===undefined) delete holder.smartPrescriptionBackendPrisma;
    else holder.smartPrescriptionBackendPrisma=previous;
  }
});
