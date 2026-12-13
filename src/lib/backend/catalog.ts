import { distance as editDistance } from 'fastest-levenshtein';
import { Prisma } from '@/generated/prisma/client';
import { z } from 'zod';
import { db } from './db';
import { ApiError } from './http';

const draftVersion = 'smartprescription-catalog-20261129-draft-v1';
export async function catalogVersion() {
  const p = db();
  const select = { id: true, version: true, status: true } as const;
  const current = await p.dataVersion.findFirst({ where: { status: 'PUBLISHED', isCurrent: true }, select });
  if (current) return { ...current, demo: false };
  if (process.env.NODE_ENV === 'development' && process.env.SMARTPRESCRIPTION_ALLOW_DRAFT_CATALOG === '1') {
    const draft = await p.dataVersion.findFirst({ where: { version: draftVersion, status: 'DRAFT' }, select });
    if (draft) {
      const stages = await p.dataImportBatch.findMany({ where: { dataVersionId: draft.id }, select: { status: true, name: true } });
      if (stages.length === 7 && stages.every(s => s.status === 'COMPLETED') && ['dav_ing','dd_ing','drug','link','alias','interaction','document'].every(name => stages.some(s => s.name === name))) return { ...draft, demo: true };
    }
  }
  throw new ApiError(503, 'CATALOG_UNAVAILABLE', 'Chưa có phiên bản danh mục được phép sử dụng');
}
const catalogMeta = (version: Awaited<ReturnType<typeof catalogVersion>>) => ({ version: version.version, status: version.status, demo: version.demo, clinicalVerified: false, notice: 'Dữ liệu đăng ký thuốc và thành phần ứng viên; không dùng để kết luận an toàn hoặc thay đổi điều trị.' });
const accented = 'àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ';
const plain = 'a'.repeat(17) + 'e'.repeat(11) + 'i'.repeat(5) + 'o'.repeat(17) + 'u'.repeat(11) + 'y'.repeat(5) + 'd';
export function fold(value: string) { return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd').trim(); }
const folded = (field: Prisma.Sql) => Prisma.sql`translate(lower(coalesce(${field}, '')), ${accented}, ${plain})`;
const querySchema = z.object({ q: z.string().trim().max(100).default(''), page: z.coerce.number().int().min(1).max(1000).default(1), limit: z.coerce.number().int().min(1).max(50).default(20), dosageForm: z.string().trim().max(100).default(''), manufacturer: z.string().trim().max(150).default('') });
const listFields = { id: true, code: true, name: true, registrationNumber: true, strengthText: true, dosageForm: true, manufacturer: true, country: true, ingredientTextRaw: true, ingredientMappingStatus: true, isExpired: true, isWithdrawn: true } as const;
type ListRow = Prisma.DrugGetPayload<{ select: typeof listFields }>;

export type FuzzyCatalogEntry = {
  id: string;
  name: string;
  foldedName: string;
  strippedName: string;
  firstToken: string;
  foldedForm: string;
  foldedManufacturer: string;
};

type FuzzyCatalogCache = {
  versionId: string;
  entries: FuzzyCatalogEntry[];
  expiresAt: number;
};

let fuzzyCache: FuzzyCatalogCache | null = null;

export function buildFuzzyCatalogEntry(row: {
  id: string;
  name: string;
  dosageForm: string | null;
  manufacturer: string | null;
}): FuzzyCatalogEntry {
  const foldedName = fold(row.name).replace(/\s+/g, ' ');
  const strippedName = foldedName
    .replace(/\s+\d+(?:[.,]\d+)?\s*(?:mg|mcg|g|ml|iu|%)\b.*$/i, '')
    .trim();
  const firstToken = (strippedName.split(' ')[0] ?? '').replace(/[^a-z0-9]/g, '');
  return {
    id: row.id,
    name: row.name,
    foldedName,
    strippedName: strippedName || foldedName,
    firstToken,
    foldedForm: fold(row.dosageForm ?? ''),
    foldedManufacturer: fold(row.manufacturer ?? '')
  };
}

function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 0;
  return 1 - editDistance(a, b) / maxLen;
}

export function rankFuzzyCatalogEntries(
  query: string,
  entries: readonly FuzzyCatalogEntry[],
  filters: { dosageForm?: string; manufacturer?: string } = {},
  maxResults = 100
): Array<{ id: string; score: number }> {
  // Manual search fallback only; preserve raw input and exact SQL search.
  // Strip common OCR leading dot/quote artifacts, not digits or internal punctuation.
  const q = fold(query).replace(/^[.\s“”„‘’"']+/u, '').replace(/\s+/g, ' ').trim();
  if (q.length < 3 || q.length > 100 || !/\p{L}/u.test(q)) return [];

  const qStripped = q
    .replace(/\s+\d+(?:[.,]\d+)?\s*(?:mg|mcg|g|ml|iu|%)\b.*$/i, '')
    .trim() || q;
  const isSingleToken = !qStripped.includes(' ');
  const formFilter = filters.dosageForm ? fold(filters.dosageForm) : '';
  const mfgFilter = filters.manufacturer ? fold(filters.manufacturer) : '';
  const threshold = qStripped.length <= 5 ? 0.8 : 0.72;

  const ranked: Array<{ id: string; name: string; score: number }> = [];

  for (const entry of entries) {
    if (formFilter && !entry.foldedForm.includes(formFilter)) continue;
    if (mfgFilter && !entry.foldedManufacturer.includes(mfgFilter)) continue;

    let bestScore = 0;
    const candidates = [entry.foldedName, entry.strippedName];
    if (isSingleToken && qStripped.length >= 4 && entry.firstToken.length >= 4) {
      candidates.push(entry.firstToken);
    }

    for (const target of candidates) {
      const maxLen = Math.max(qStripped.length, target.length);
      if (maxLen === 0) continue;
      const upperBound = 1 - Math.abs(qStripped.length - target.length) / maxLen;
      if (upperBound < threshold) continue;
      const score = similarity(qStripped, target);
      if (score > bestScore) bestScore = score;
    }

    if (bestScore < threshold) continue;
    ranked.push({ id: entry.id, name: entry.name, score: Number(bestScore.toFixed(6)) });
  }

  ranked.sort((a, b) =>
    b.score - a.score ||
    (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );

  return ranked.slice(0, maxResults).map(({ id, score }) => ({ id, score }));
}

async function getFuzzyCatalogEntries(versionId: string): Promise<FuzzyCatalogEntry[]> {
  if (fuzzyCache && fuzzyCache.versionId === versionId && fuzzyCache.expiresAt > Date.now()) {
    return fuzzyCache.entries;
  }
  const rows = await db().drug.findMany({
    where: { dataVersionId: versionId, isActive: true },
    select: { id: true, name: true, dosageForm: true, manufacturer: true },
    orderBy: [{ name: 'asc' }, { id: 'asc' }]
  });
  const entries = rows.map(buildFuzzyCatalogEntry);
  fuzzyCache = {
    versionId,
    entries,
    expiresAt: Date.now() + 300_000
  };
  return entries;
}

export async function searchDrugs(params: URLSearchParams) {
  const input = querySchema.parse(Object.fromEntries(params));
  const version = await catalogVersion();
  const q = fold(input.q);
  const name = folded(Prisma.sql`d.name`);
  const registration = folded(Prisma.sql`d."registrationNumber"`);
  const oldRegistration = folded(Prisma.sql`d."previousRegistrationNumber"`);
  const ingredient = folded(Prisma.sql`d."ingredientTextRaw"`);
  const form = folded(Prisma.sql`d."dosageForm"`);
  const manufacturer = folded(Prisma.sql`d.manufacturer`);
  const conditions = [Prisma.sql`d."dataVersionId" = ${version.id} AND d."isActive" = true`];
  if (q) conditions.push(Prisma.sql`(strpos(${name}, ${q}) > 0 OR strpos(${registration}, ${q}) > 0 OR strpos(${oldRegistration}, ${q}) > 0 OR strpos(${ingredient}, ${q}) > 0

    OR EXISTS (

      SELECT 1
      FROM drug_ingredients di

      JOIN active_ingredients ai
        ON ai.id=di."ingredientId"

      WHERE di."drugId"=d.id

      AND ai."dataVersionId"=d."dataVersionId"

      AND strpos(
        ${folded(Prisma.sql`ai.name`)},
        ${q}
      ) > 0
    )

    OR EXISTS (

      SELECT 1
      FROM drug_aliases da

      WHERE da."drugId"=d.id

      AND strpos(
        ${folded(Prisma.sql`da.alias`)},
        ${q}
      ) > 0
    )
    )`);
  if (input.dosageForm) conditions.push(Prisma.sql`strpos(${form}, ${fold(input.dosageForm)}) > 0`);
  if (input.manufacturer) conditions.push(Prisma.sql`strpos(${manufacturer}, ${fold(input.manufacturer)}) > 0`);
  const where = Prisma.join(conditions, ' AND ');
  const order = q ? Prisma.sql`CASE WHEN ${registration} = ${q} OR ${oldRegistration} = ${q} THEN 0 WHEN ${name} = ${q} THEN 1 WHEN strpos(${name}, ${q}) = 1 THEN 2 WHEN strpos(${name}, ${q}) > 0 THEN 3 ELSE 4 END, d.name, d.id` : Prisma.sql`d.name, d.id`;
  const p = db();
  const [items, counts] = await Promise.all([
    p.$queryRaw<ListRow[]>(Prisma.sql`SELECT d.id, d.code, d.name, d."registrationNumber", d."strengthText", d."dosageForm", d.manufacturer, d.country, d."ingredientTextRaw", d."ingredientMappingStatus"::text AS "ingredientMappingStatus", d."isExpired", d."isWithdrawn" FROM drugs d WHERE ${where} ORDER BY ${order} LIMIT ${input.limit} OFFSET ${(input.page - 1) * input.limit}`),
    p.$queryRaw<{ count: bigint }[]>(Prisma.sql`SELECT count(*) AS count FROM drugs d WHERE ${where}`)
  ]);
  const total = Number(counts[0]?.count ?? 0);

  if (total === 0 && q.length >= 3) {
    const entries = await getFuzzyCatalogEntries(version.id);
    const fuzzyMatches = rankFuzzyCatalogEntries(input.q, entries, {
      dosageForm: input.dosageForm,
      manufacturer: input.manufacturer
    });
    const fuzzyTotal = fuzzyMatches.length;
    if (fuzzyTotal > 0) {
      const offset = (input.page - 1) * input.limit;
      const pageMatches = fuzzyMatches.slice(offset, offset + input.limit);
      const pageIds = pageMatches.map(m => m.id);
      const rows = pageIds.length
        ? await p.drug.findMany({
            where: { id: { in: pageIds }, dataVersionId: version.id, isActive: true },
            select: listFields
          })
        : [];
      const byId = new Map(rows.map(r => [r.id, r]));
      const orderedItems = pageIds.flatMap(id => {
        const row = byId.get(id);
        return row ? [row] : [];
      });
      return {
        items: orderedItems,
        pagination: {
          page: input.page,
          limit: input.limit,
          total: fuzzyTotal,
          totalPages: Math.ceil(fuzzyTotal / input.limit)
        },
        catalog: catalogMeta(version)
      };
    }
  }

  return { items, pagination: { page: input.page, limit: input.limit, total, totalPages: Math.ceil(total / input.limit) }, catalog: catalogMeta(version) };
}
function publicUrl(value: string | null) { try { const u = new URL(value ?? ''); return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password ? u.href : null; } catch { return null; } }
export async function drugDetail(id: string) {
  if (!id || id.length > 100) throw new ApiError(404, 'DRUG_NOT_FOUND', 'Không tìm thấy thuốc');
  const version = await catalogVersion();
  const item = await db().drug.findFirst({ where: { id, dataVersionId: version.id, isActive: true }, select: { ...listFields, route: true, packaging: true, registrationCompany: true, previousRegistrationNumber: true, registrationDate: true, registrationExpiryDate: true,
    source: { select: { name: true, publisher: true, url: true, citation: true } },
    ingredients: { select: { id: true, ingredientNameRaw: true, substanceForm: true,

    strengthText:true,

    strengthValue:true,

    strengthUnit:true,

    denominatorValue:true,

    denominatorUnit:true,

    mappingStatus: true,

    ingredient: { select: { id: true, name: true } } }, orderBy: { id: 'asc' } },
    documents: { select: { id: true, documentType: true,

    title: true,

    url: true,

    sourceLocator:true,

    language:true,

    publishedAt:true,

    data_sources:{

      select:{

        name:true,

        citation:true
      }
    } }, orderBy: { id: 'asc' } },
    clinicalInformation: {

      where:{

        reviewStatus:'VERIFIED',

        reviewedById:{
          not:null
        },

        reviewedAt:{
          not:null,
          lte:new Date()
        },

        sourceLocator:{
          not:null
        }
      }, select: { indications: true, contraindications: true, adverseEffects: true, warnings: true, dosageInstructions: true,

    reviewStatus: true,

    sourceLocator:true,

    reviewedAt:true,

    data_sources:{

      select:{

        name:true,

        citation:true
      }
    } }, take: 10 }
  } });
  if (!item) throw new ApiError(404, 'DRUG_NOT_FOUND', 'Không tìm thấy thuốc');
  const clinicalInformation=

      version.status==='PUBLISHED'

        ? item.clinicalInformation.filter(

          row=>Boolean(
            row.sourceLocator?.trim()
          )
        )

        : [];

    const missingFields=[

      ['strengthText',item.strengthText],

      ['dosageForm',item.dosageForm],

      ['route',item.route],

      ['registrationNumber',item.registrationNumber]

    ].filter(

      ([,value])=>!value?.trim()

    ).map(([key])=>key);

    return {

      ...item,

      clinicalInformation,

      clinicalInformationStatus:

        clinicalInformation.length>0

          ? 'VERIFIED_RECORDS_AVAILABLE'

          : 'INSUFFICIENT_VERIFIED_DATA',

      missingFields,

      source: { ...item.source, url: publicUrl(item.source.url) }, documents: item.documents.map(d => ({ ...d, url: publicUrl(d.url) })), catalog: catalogMeta(version) };
}

export async function relatedDrugs(_id:string){

  throw new ApiError(

    410,

    'FEATURE_REMOVED',

    'Related drug suggestions are outside the project scope'
  );
}