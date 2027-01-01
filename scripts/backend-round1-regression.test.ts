import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeProfileRelation,
  isValidProfileName,
  profileSchema,
  todayInVietnamYmd,
  isValidBirthDate,
  createPrescription,
  patchPrescription,
  confirmPrescription,
  patchSchema,
  confirmSchema
} from '../src/lib/backend/prescriptions';
import { createGuestPrescription } from '../src/lib/backend/guest-prescriptions';
import { buildFuzzyCatalogEntry, rankFuzzyCatalogEntries, catalogVersion } from '../src/lib/backend/catalog';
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

type FakeRx = {
  id: string;
  profileId: string | null;
  guestSessionId: string | null;
  title: string | null;
  prescriptionDate: Date | null;
  hospitalName: string | null;
  doctorName: string | null;
  imageKey: string | null;
  status: 'DRAFT' | 'CONFIRMED' | 'ANALYZED';
  revision: number;
  confirmedAt: Date | null;
  confirmedRevision: number | null;
  createdAt: Date;
  updatedAt: Date;
};

type FakeItem = {
  id: string;
  prescriptionId: string;
  drugId: string | null;
  drugName: string;
  drugNameRaw: string | null;
  strengthText: string | null;
  dosageForm: string | null;
  route: string | null;
  dosePerIntake: string | null;
  doseUnit: string | null;
  frequencyPerDay: string | null;
  durationDays: number | null;
  quantity: string | null;
  quantityUnit: string | null;
  usageText: string | null;
  matchStatus: string;
  matchScore: number | null;
  isConfirmed: boolean;
  usageStatus: string;
  sortOrder: number;
};

function createFakeDb(opts: { versionStatus?: 'DRAFT' | 'PUBLISHED'; versionIsCurrent?: boolean } = {}) {
  const versionId = 'sp26v1_version';
  const versionName = 'smartprescription-catalog-20261129-draft-v1';
  const versionStatus = opts.versionStatus ?? 'DRAFT';
  const versionIsCurrent = opts.versionIsCurrent ?? false;
  const stages = ['dav_ing', 'dd_ing', 'drug', 'link', 'alias', 'interaction', 'document', 'mapping'];

  const profiles = new Map<string, { id: string; userId: string }>([
    ['prof_1', { id: 'prof_1', userId: 'user_1' }]
  ]);
  const guestSessions = new Map<string, { id: string; revokedAt: Date | null; lastActivityAt: Date }>([
    ['guest_1', { id: 'guest_1', revokedAt: null, lastActivityAt: new Date() }]
  ]);
  const drugs = new Map<string, { id: string; name: string; dataVersionId: string; isActive: boolean }>([
    ['drug_1', { id: 'drug_1', name: 'Paracetamol 500mg', dataVersionId: versionId, isActive: true }],
    ['drug_inactive', { id: 'drug_inactive', name: 'Inactive Drug', dataVersionId: versionId, isActive: false }]
  ]);
  const prescriptions = new Map<string, FakeRx>();
  const items: FakeItem[] = [];
  let seq = 1;

  const matchesOwner = (rx: FakeRx, where: Record<string, unknown>) => {
    if (where.id && rx.id !== where.id) return false;
    if (where.revision !== undefined && rx.revision !== where.revision) return false;
    if (where.status !== undefined && rx.status !== where.status) return false;
    if (where.guestSessionId === null) {
      if (rx.guestSessionId !== null) return false;
      const profileFilter = where.profile as { userId?: string } | undefined;
      if (profileFilter?.userId) {
        const prof = rx.profileId ? profiles.get(rx.profileId) : undefined;
        if (!prof || prof.userId !== profileFilter.userId) return false;
      }
    } else if (typeof where.guestSessionId === 'string') {
      if (rx.guestSessionId !== where.guestSessionId || rx.profileId !== null) return false;
      const gs = guestSessions.get(where.guestSessionId);
      if (!gs || gs.revokedAt !== null) return false;
    }
    return true;
  };

  const client: Record<string, unknown> = {
    dataVersion: {
      findFirst: async ({ where }: { where: { status?: string; isCurrent?: boolean; version?: string } }) => {
        if (where.status && where.status !== versionStatus) return null;
        if (where.isCurrent !== undefined && where.isCurrent !== versionIsCurrent) return null;
        if (where.version && where.version !== versionName) return null;
        return { id: versionId, version: versionName, status: versionStatus };
      }
    },
    dataImportBatch: {
      findMany: async ({ where }: { where: { dataVersionId: string } }) =>
        where.dataVersionId === versionId ? stages.map(name => ({ name, status: 'COMPLETED' })) : []
    },
    ingredientMapping: {
      count: async () => 1
    },
    drug: {
      findMany: async ({ where }: { where: { id: { in: string[] }; dataVersionId: string; isActive: boolean } }) =>
        where.id.in
          .map(id => drugs.get(id))
          .filter((d): d is NonNullable<typeof d> => Boolean(d && d.dataVersionId === where.dataVersionId && d.isActive === where.isActive))
          .map(({ id, name }) => ({ id, name }))
    },
    profile: {
      findFirst: async ({ where }: { where: { id: string; userId: string } }) => {
        const p = profiles.get(where.id);
        return p && p.userId === where.userId ? { id: p.id } : null;
      }
    },
    guestSession: {
      updateMany: async ({ where, data }: { where: { id: string }; data: { lastActivityAt: Date } }) => {
        const gs = guestSessions.get(where.id);
        if (!gs || gs.revokedAt !== null) return { count: 0 };
        gs.lastActivityAt = data.lastActivityAt;
        return { count: 1 };
      }
    },
    prescription: {
      count: async ({ where }: { where: { guestSessionId?: string } }) =>
        [...prescriptions.values()].filter(r => !where.guestSessionId || r.guestSessionId === where.guestSessionId).length,
      create: async ({ data }: { data: Partial<FakeRx> }) => {
        const now = new Date();
        const id = `rx_${seq++}`;
        prescriptions.set(id, {
          id,
          profileId: data.profileId ?? null,
          guestSessionId: data.guestSessionId ?? null,
          title: data.title ?? null,
          prescriptionDate: data.prescriptionDate ?? null,
          hospitalName: data.hospitalName ?? null,
          doctorName: data.doctorName ?? null,
          imageKey: null,
          status: 'DRAFT',
          revision: 1,
          confirmedAt: null,
          confirmedRevision: null,
          createdAt: now,
          updatedAt: now
        });
        return { id };
      },
      findFirst: async ({ where, select }: { where: Record<string, unknown>; select?: { _count?: unknown } }) => {
        const rx = [...prescriptions.values()].find(r => matchesOwner(r, where));
        if (!rx) return null;
        const rxItems = items
          .filter(it => it.prescriptionId === rx.id)
          .sort((a, b) => a.sortOrder - b.sortOrder);
        if (select && '_count' in select) {
          return { id: rx.id, profileId: rx.profileId, revision: rx.revision, status: rx.status, imageKey: rx.imageKey, _count: { items: rxItems.length } };
        }
        return { ...rx, items: rxItems, ocrResults: [] };
      },
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        const rx = [...prescriptions.values()].find(r => matchesOwner(r, where));
        if (!rx) return { count: 0 };
        if (data.title !== undefined) rx.title = data.title as string | null;
        if (data.hospitalName !== undefined) rx.hospitalName = data.hospitalName as string | null;
        if (data.doctorName !== undefined) rx.doctorName = data.doctorName as string | null;
        if (data.prescriptionDate !== undefined) rx.prescriptionDate = data.prescriptionDate as Date | null;
        if (data.status !== undefined) rx.status = data.status as FakeRx['status'];
        if (data.confirmedAt !== undefined) rx.confirmedAt = data.confirmedAt as Date | null;
        if (data.confirmedRevision !== undefined) rx.confirmedRevision = data.confirmedRevision as number | null;
        if (data.revision && typeof data.revision === 'object' && 'increment' in data.revision) {
          rx.revision += Number((data.revision as { increment: number }).increment);
        }
        rx.updatedAt = new Date();
        return { count: 1 };
      }
    },
    prescriptionItem: {
      deleteMany: async ({ where }: { where: { prescriptionId: string } }) => {
        for (let i = items.length - 1; i >= 0; i--) {
          if (items[i].prescriptionId === where.prescriptionId) items.splice(i, 1);
        }
        return { count: 1 };
      },
      createMany: async ({ data }: { data: Array<Record<string, unknown>> }) => {
        for (const row of data) {
          items.push({
            id: `item_${seq++}`,
            prescriptionId: String(row.prescriptionId),
            drugId: (row.drugId as string | null) ?? null,
            drugName: String(row.drugName),
            drugNameRaw: (row.drugNameRaw as string | null) ?? null,
            strengthText: (row.strengthText as string | null) ?? null,
            dosageForm: (row.dosageForm as string | null) ?? null,
            route: (row.route as string | null) ?? null,
            dosePerIntake: (row.dosePerIntake as string | null) ?? null,
            doseUnit: (row.doseUnit as string | null) ?? null,
            frequencyPerDay: (row.frequencyPerDay as string | null) ?? null,
            durationDays: (row.durationDays as number | null) ?? null,
            quantity: (row.quantity as string | null) ?? null,
            quantityUnit: (row.quantityUnit as string | null) ?? null,
            usageText: (row.usageText as string | null) ?? null,
            matchStatus: String(row.matchStatus),
            matchScore: null,
            isConfirmed: Boolean(row.isConfirmed),
            usageStatus: String(row.usageStatus ?? 'UNKNOWN'),
            sortOrder: Number(row.sortOrder ?? 0)
          });
        }
        return { count: data.length };
      },
      updateMany: async ({ where, data }: { where: { prescriptionId: string; usageStatus?: string }; data: { isConfirmed?: boolean; usageStatus?: string } }) => {
        let count = 0;
        for (const it of items) {
          if (it.prescriptionId === where.prescriptionId && (!where.usageStatus || it.usageStatus === where.usageStatus)) {
            if (data.isConfirmed !== undefined) it.isConfirmed = data.isConfirmed;
            if (data.usageStatus !== undefined) it.usageStatus = data.usageStatus;
            count++;
          }
        }
        return { count };
      }
    },
    $transaction: async <T>(fn: (tx: Record<string, unknown>) => Promise<T>): Promise<T> => fn(client)
  };

  return client;
}

const g = globalThis as typeof globalThis & { smartPrescriptionBackendPrisma?: unknown };

async function withFakeEnv<T>(
  opts: { nodeEnv: string; allowDraft?: string; versionStatus?: 'DRAFT' | 'PUBLISHED'; versionIsCurrent?: boolean },
  fn: () => Promise<T>
) {
  const prevPrisma = g.smartPrescriptionBackendPrisma;
  const env = process.env as Record<string, string | undefined>;
  const prevNodeEnv = env.NODE_ENV;
  const prevAllowDraft = env.SMARTPRESCRIPTION_ALLOW_DRAFT_CATALOG;
  g.smartPrescriptionBackendPrisma = createFakeDb({
    versionStatus: opts.versionStatus,
    versionIsCurrent: opts.versionIsCurrent
  });
  env.NODE_ENV = opts.nodeEnv;
  if (opts.allowDraft === undefined) delete env.SMARTPRESCRIPTION_ALLOW_DRAFT_CATALOG;
  else env.SMARTPRESCRIPTION_ALLOW_DRAFT_CATALOG = opts.allowDraft;
  try {
    return await fn();
  } finally {
    g.smartPrescriptionBackendPrisma = prevPrisma;
    env.NODE_ENV = prevNodeEnv;
    if (prevAllowDraft === undefined) delete env.SMARTPRESCRIPTION_ALLOW_DRAFT_CATALOG;
    else env.SMARTPRESCRIPTION_ALLOW_DRAFT_CATALOG = prevAllowDraft;
  }
}

test('catalogVersion returns sp26v1_version DRAFT only in development with flag', async () => {
  await withFakeEnv({ nodeEnv: 'development', allowDraft: '1', versionStatus: 'DRAFT', versionIsCurrent: false }, async () => {
    const v = await catalogVersion();
    assert.equal(v.id, 'sp26v1_version');
    assert.equal(v.status, 'DRAFT');
    assert.equal(v.demo, true);
  });

  await withFakeEnv({ nodeEnv: 'development', versionStatus: 'DRAFT', versionIsCurrent: false }, async () => {
    await assert.rejects(
      () => catalogVersion(),
      (e: unknown) => e instanceof ApiError && e.status === 503 && e.code === 'CATALOG_UNAVAILABLE'
    );
  });

  await withFakeEnv({ nodeEnv: 'production', allowDraft: '1', versionStatus: 'DRAFT', versionIsCurrent: false }, async () => {
    await assert.rejects(
      () => catalogVersion(),
      (e: unknown) => e instanceof ApiError && e.status === 503 && e.code === 'CATALOG_UNAVAILABLE'
    );
  });
});

test('user lifecycle: create -> patch (catalog + custom) -> confirm -> edit resets confirmation', async () => {
  await withFakeEnv({ nodeEnv: 'development', allowDraft: '1', versionStatus: 'DRAFT', versionIsCurrent: false }, async () => {
    const created = await createPrescription('user_1', { profileId: 'prof_1', title: 'Đơn khám 1' });
    assert.equal(created.status, 'DRAFT');
    assert.equal(created.revision, 1);

    // Reject empty confirm
    await assert.rejects(
      () => confirmPrescription('user_1', created.id, confirmSchema.parse({ revision: 1, reviewed: true })),
      (e: unknown) => e instanceof ApiError && e.status === 400 && e.code === 'EMPTY_PRESCRIPTION'
    );

    // Patch with valid drugId + custom item (drugId: null)
    const patch1 = patchSchema.parse({
      revision: 1,
      title: 'Đơn khám 1 (cập nhật)',
      items: [
        { drugId: 'drug_1', drugName: 'Ignored Name', dosePerIntake: '1', doseUnit: 'viên', frequencyPerDay: '2', usageStatus: 'ACTIVE' },
        { drugId: null, drugName: 'Thuốc tự nhập', usageStatus: 'UNKNOWN' }
      ]
    });
    const patched = await patchPrescription('user_1', created.id, patch1);
    assert.equal(patched.revision, 2);
    assert.equal(patched.status, 'DRAFT');
    assert.equal(patched.confirmedAt, null);
    assert.equal(patched.items.length, 2);
    assert.equal(patched.items[0].drugName, 'Paracetamol 500mg');
    assert.equal(patched.items[0].matchStatus, 'MANUAL');
    assert.equal(patched.items[0].isConfirmed, false);
    assert.equal(patched.items[1].drugId, null);
    assert.equal(patched.items[1].drugName, 'Thuốc tự nhập');
    assert.equal(patched.items[1].matchStatus, 'UNMATCHED');

    // Reject invalid/inactive drugId
    await assert.rejects(
      () => patchPrescription('user_1', created.id, patchSchema.parse({
        revision: 2,
        items: [{ drugId: 'drug_inactive', drugName: 'Bad', usageStatus: 'UNKNOWN' }]
      })),
      (e: unknown) => e instanceof ApiError && e.status === 400 && e.code === 'INVALID_DRUG_ID'
    );

    // Confirm at revision 2
    const confirmed = await confirmPrescription('user_1', created.id, confirmSchema.parse({ revision: 2, reviewed: true }));
    assert.equal(confirmed.status, 'CONFIRMED');
    assert.equal(confirmed.revision, 2);
    assert.equal(confirmed.confirmedRevision, 2);
    assert.ok(confirmed.confirmedAt instanceof Date);
    assert.ok(confirmed.items.every(i => i.isConfirmed));
    assert.deepEqual(confirmed.items.map(i => i.usageStatus), ['ACTIVE', 'ACTIVE']);

    // Edit after confirm -> increments revision, resets status/confirmedAt/confirmedRevision/isConfirmed
    const reEdited = await patchPrescription('user_1', created.id, patchSchema.parse({
      revision: 2,
      title: 'Đơn sửa sau xác nhận',
      items: [{ drugId: 'drug_1', drugName: 'Paracetamol', usageStatus: 'ACTIVE' }]
    }));
    assert.equal(reEdited.status, 'DRAFT');
    assert.equal(reEdited.revision, 3);
    assert.equal(reEdited.confirmedAt, null);
    assert.equal(reEdited.confirmedRevision, null);
    assert.equal(reEdited.items.length, 1);
    assert.equal(reEdited.items[0].isConfirmed, false);

    // Stale revision conflict
    await assert.rejects(
      () => patchPrescription('user_1', created.id, patchSchema.parse({ revision: 2, items: [] })),
      (e: unknown) => e instanceof ApiError && e.status === 409 && e.code === 'REVISION_CONFLICT'
    );
  });
});

test('guest lifecycle: create -> patch (catalog + custom) -> confirm -> edit resets confirmation', async () => {
  await withFakeEnv({ nodeEnv: 'development', allowDraft: '1', versionStatus: 'DRAFT', versionIsCurrent: false }, async () => {
    const owner = { guestSessionId: 'guest_1' };
    const created = await createGuestPrescription('guest_1', { title: 'Đơn khách' });
    assert.equal(created.status, 'DRAFT');
    assert.equal(created.revision, 1);
    assert.equal(created.imageUrl, null);

    const patched = await patchPrescription(owner, created.id, patchSchema.parse({
      revision: 1,
      items: [
        { drugId: 'drug_1', drugName: 'Para', usageStatus: 'ACTIVE' },
        { drugId: null, drugName: 'Vitamin tự nhập', usageStatus: 'UNKNOWN' }
      ]
    }));
    assert.equal(patched.revision, 2);
    assert.equal(patched.items.length, 2);
    assert.equal(patched.items[0].drugName, 'Paracetamol 500mg');
    assert.equal(patched.items[1].matchStatus, 'UNMATCHED');

    const confirmed = await confirmPrescription(owner, created.id, confirmSchema.parse({ revision: 2, reviewed: true }));
    assert.equal(confirmed.status, 'CONFIRMED');
    assert.equal(confirmed.confirmedRevision, 2);
    assert.ok(confirmed.confirmedAt instanceof Date);

    const reEdited = await patchPrescription(owner, created.id, patchSchema.parse({
      revision: 2,
      items: [{ drugId: null, drugName: 'Thuốc thay thế', usageStatus: 'UNKNOWN' }]
    }));
    assert.equal(reEdited.status, 'DRAFT');
    assert.equal(reEdited.revision, 3);
    assert.equal(reEdited.confirmedAt, null);
    assert.equal(reEdited.confirmedRevision, null);
    assert.equal(reEdited.items[0].isConfirmed, false);
  });
});
