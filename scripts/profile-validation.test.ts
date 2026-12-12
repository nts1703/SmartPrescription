import test from 'node:test';
import assert from 'node:assert/strict';

import {
  profileSchema,
  isValidBirthDate,
  isValidProfileName,
  normalizeProfileRelation,
  todayInVietnamYmd
} from '../src/lib/backend/prescriptions';
import { updateProfileSchema } from '../src/lib/backend/profile-management';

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