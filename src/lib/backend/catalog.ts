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
      const mappings=await p.ingredientMapping.count({where:{dataVersionId:draft.id}});
      const required=['dav_ing','dd_ing','drug','link','alias','interaction','document'];
      const complete=stages.every(s=>s.status==='COMPLETED')&&required.every(name=>stages.some(s=>s.name===name));
      const mappingStage=stages.find(s=>s.name==='mapping');
      if (complete && mappings>0 && (!mappingStage || mappingStage.status==='COMPLETED')) return { ...draft, demo: true };
    }
  }
  throw new ApiError(503, 'CATALOG_UNAVAILABLE', 'Chưa có phiên bản danh mục được phép sử dụng');
}
const catalogMeta = (version: Awaited<ReturnType<typeof catalogVersion>>) => ({ version: version.version, status: version.status, demo: version.demo, clinicalVerified: false, notice: 'Dữ liệu đăng ký thuốc và thành phần ứng viên; không dùng để kết luận an toàn hoặc thay đổi điều trị.' });
const accented = 'àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ';
const plain = 'a'.repeat(17) + 'e'.repeat(11) + 'i'.repeat(5) + 'o'.repeat(17) + 'u'.repeat(11) + 'y'.repeat(5) + 'd';
export function fold(value: string) { return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd').trim(); }
const folded = (field: Prisma.Sql) => Prisma.sql`translate(lower(coalesce(${field}, '')), ${accented}, ${plain})`;
const querySchema = z.object({
  q:z.string().trim().max(100).default(''),
  page:z.coerce.number().int().min(1).max(1000).default(1),
  limit:z.coerce.number().int().min(1).max(50).default(20),
  dosageForm:z.string().trim().max(100).default(''),
  strength:z.string().trim().max(100).default(''),
  manufacturer:z.string().trim().max(150).default(''),
  grouped:z.enum(['0','1']).default('0')
});
export function parseDrugSearchParams(params:URLSearchParams) {
  return querySchema.parse(Object.fromEntries(params));
}
const variantsQuerySchema=z.object({
  name:z.string().trim().max(300).optional(),
  groupKey:z.string().trim().max(300).optional(),
  page:z.coerce.number().int().min(1).max(1000).default(1),
  limit:z.coerce.number().int().min(1).max(50).default(20),
  dosageForm:z.string().trim().max(100).default(''),
  strength:z.string().trim().max(100).default(''),
  manufacturer:z.string().trim().max(150).default('')
}).refine(input=>Boolean(input.name?.trim()||input.groupKey?.trim()),'name or groupKey is required');
export function parseDrugGroupVariantParams(params:URLSearchParams) {
  const parsed=variantsQuerySchema.parse(Object.fromEntries(params));
  return {...parsed,name:(parsed.groupKey??parsed.name??'').trim()};
}
const groupStrengthSuffix=/\s+\d+(?:[.,]\d+)?\s*(?:[a-zµμ]+(?:\s*\/\s*\d+(?:[.,]\d+)?\s*[a-zµμ]+)?|%)?$/iu;
function normalizeDrugGroupName(name:string) {
  return name.normalize('NFC').trim().replace(/\s+/g,' ').replace(groupStrengthSuffix,'').trim().replace(/\s+/g,' ');
}
export function normalizeDrugGroupKey(name:string) {
  return normalizeDrugGroupName(name).toLowerCase();
}
const groupNameSql=(field:Prisma.Sql)=>Prisma.sql`btrim(regexp_replace(btrim(coalesce(${field},'')),'[[:space:]]+[0-9]+([.,][0-9]+)?[[:space:]]*([[:alpha:]µμ]+([[:space:]]*/[[:space:]]*[0-9]+([.,][0-9]+)?[[:space:]]*[[:alpha:]µμ]+)?|%)?$','','i'))`;
const groupKeySql=(field:Prisma.Sql)=>Prisma.sql`lower(${groupNameSql(field)})`;
const listFields = { id: true, code: true, name: true, registrationNumber: true, strengthText: true, dosageForm: true, manufacturer: true, country: true, ingredientTextRaw: true, ingredientMappingStatus: true, isExpired: true, isWithdrawn: true } as const;
type ListRow = Prisma.DrugGetPayload<{ select: typeof listFields }>;

export type FuzzyCatalogEntry = {
  id: string;
  name: string;
  foldedName: string;
  strippedName: string;
  firstToken: string;
  foldedForm: string;
  foldedStrength: string;
  foldedManufacturer: string;
};

export function buildFuzzyCatalogEntry(row: {
  id: string;
  name: string;
  dosageForm: string | null;
  strengthText?: string | null;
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
    foldedStrength: fold(row.strengthText ?? ''),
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
  filters: { dosageForm?: string; strength?: string; manufacturer?: string } = {},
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
  const strengthFilter = filters.strength ? fold(filters.strength) : '';
  const mfgFilter = filters.manufacturer ? fold(filters.manufacturer) : '';
  const threshold = qStripped.length <= 5 ? 0.8 : 0.72;

  const ranked: Array<{ id: string; name: string; score: number }> = [];

  for (const entry of entries) {
    if (formFilter && !entry.foldedForm.includes(formFilter)) continue;
    if (strengthFilter && !entry.foldedStrength.includes(strengthFilter)) continue;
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

function buildDrugSearchWhere(versionId:string,input:ReturnType<typeof querySchema.parse>) {
  const q=fold(input.q);
  const name = folded(Prisma.sql`d.name`);
  const registration = folded(Prisma.sql`d."registrationNumber"`);
  const oldRegistration = folded(Prisma.sql`d."previousRegistrationNumber"`);
  const ingredient = folded(Prisma.sql`d."ingredientTextRaw"`);
  const form = folded(Prisma.sql`d."dosageForm"`);
  const strength = folded(Prisma.sql`d."strengthText"`);
  const manufacturer = folded(Prisma.sql`d.manufacturer`);
  const conditions = [Prisma.sql`d."dataVersionId" = ${versionId} AND d."isActive" = true`];
  if (q) conditions.push(Prisma.sql`(strpos(${name}, ${q}) > 0 OR strpos(${registration}, ${q}) > 0 OR strpos(${oldRegistration}, ${q}) > 0 OR strpos(${ingredient}, ${q}) > 0
    OR EXISTS (
      SELECT 1
      FROM drug_ingredients di
      JOIN active_ingredients ai
        ON ai.id=di."ingredientId"
      WHERE di."drugId"=d.id
      AND ai."dataVersionId"=d."dataVersionId"
      AND strpos(${folded(Prisma.sql`ai.name`)},${q}) > 0
    )
    OR EXISTS (
      SELECT 1
      FROM drug_aliases da
      WHERE da."drugId"=d.id
      AND strpos(${folded(Prisma.sql`da.alias`)},${q}) > 0
    )
  )`);
  if (input.dosageForm) conditions.push(Prisma.sql`strpos(${form}, ${fold(input.dosageForm)}) > 0`);
  if (input.strength) conditions.push(Prisma.sql`strpos(${strength}, ${fold(input.strength)}) > 0`);
  if (input.manufacturer) conditions.push(Prisma.sql`strpos(${manufacturer}, ${fold(input.manufacturer)}) > 0`);
  return {where:Prisma.join(conditions,' AND '),q,name,registration,oldRegistration};
}

async function getFuzzyCatalogEntries(versionId:string,query:string):Promise<FuzzyCatalogEntry[]> {
  const prefix=fold(query).replace(/\s+/g,' ').trim().slice(0,2);
  if(!prefix) return [];
  const rows=await db().$queryRaw<Array<{id:string;name:string;dosageForm:string|null;strengthText:string|null;manufacturer:string|null}>>(Prisma.sql`
    SELECT d.id,d.name,d."dosageForm",d."strengthText",d.manufacturer
    FROM drugs d
    WHERE d."dataVersionId"=${versionId} AND d."isActive"=true
      AND (strpos(${folded(Prisma.sql`d.name`)},${prefix})>0
        OR strpos(${folded(Prisma.sql`d."ingredientTextRaw"`)},${prefix})>0)
    ORDER BY d.name,d.id
    LIMIT 5000
  `);
  return rows.map(buildFuzzyCatalogEntry);
}

type DrugGroupRow = {
  groupKey:string;
  displayName:string;
  activeIngredients:string[];
  strengths:string[];
  dosageForms:string[];
  variantCount:number;
  sampleManufacturers:string[];
  representativeDrugId:string;
};

function matchedDrugsCte(where:Prisma.Sql,versionId:string,q:string) {
  const normalizedGroupKey=groupKeySql(Prisma.sql`d.name`);
  const relevanceRank=q
    ? Prisma.sql`CASE WHEN ${normalizedGroupKey}=${q} THEN 0 WHEN strpos(${normalizedGroupKey},${q})=1 THEN 1 ELSE 2 END`
    : Prisma.sql`0`;
  return Prisma.sql`WITH all_group_popularity AS (
    SELECT ${groupKeySql(Prisma.sql`d.name`)} AS "groupKey",count(DISTINCT d.id)::int AS popularity
    FROM drugs d
    WHERE d."dataVersionId"=${versionId} AND d."isActive"=true
    GROUP BY ${groupKeySql(Prisma.sql`d.name`)}
  ), matched AS (
    SELECT d.id,d.code,d.name,d."registrationNumber",d."strengthText",d."dosageForm",d.manufacturer,d.country,
      d."ingredientTextRaw",d."ingredientMappingStatus"::text AS "ingredientMappingStatus",d."isExpired",d."isWithdrawn",d."dataVersionId",
      ${groupKeySql(Prisma.sql`d.name`)} AS "groupKey",
      ${groupNameSql(Prisma.sql`d.name`)} AS "groupName",
      ${relevanceRank}::int AS "relevanceRank"
    FROM drugs d
    WHERE ${where}
  ), ranked_groups AS (
    SELECT m."groupKey",min(m."relevanceRank")::int AS "relevanceRank"
    FROM matched m
    GROUP BY m."groupKey"
  )`;
}

async function searchDrugGroups(
  version:Awaited<ReturnType<typeof catalogVersion>>,
  input:ReturnType<typeof querySchema.parse>
) {
  const p=db();
  const {where,q}=buildDrugSearchWhere(version.id,input);
  const cte=matchedDrugsCte(where,version.id,q);
  const [items,countRows,dosageRows,manufacturerRows]=await Promise.all([
    p.$queryRaw<DrugGroupRow[]>(Prisma.sql`
      ${cte},
      grouped AS (
        SELECT
          m."groupKey",
          min(m."groupName") AS "displayName",
          COALESCE(
            array_agg(DISTINCT COALESCE(NULLIF(btrim(di."ingredientNameRaw"),''),ai.name,NULLIF(btrim(m."ingredientTextRaw"),'')))
              FILTER (WHERE COALESCE(NULLIF(btrim(di."ingredientNameRaw"),''),ai.name,NULLIF(btrim(m."ingredientTextRaw"),'')) IS NOT NULL),
            ARRAY[]::text[]
          ) AS "activeIngredients",
          count(DISTINCT m.id)::int AS "variantCount",
          r."relevanceRank",
          max(popularity.popularity)::int AS popularity,
          min(m.id) AS "representativeDrugId"
        FROM matched m
        JOIN ranked_groups r ON r."groupKey"=m."groupKey"
        LEFT JOIN all_group_popularity popularity ON popularity."groupKey"=m."groupKey"
        LEFT JOIN drug_ingredients di ON di."drugId"=m.id
        LEFT JOIN active_ingredients ai ON ai.id=di."ingredientId" AND ai."dataVersionId"=m."dataVersionId"
        GROUP BY m."groupKey",r."relevanceRank"
      )
      SELECT
        g."groupKey",g."displayName",g."activeIngredients",g."variantCount",g."representativeDrugId",
        ARRAY(
          SELECT s.value FROM (
            SELECT DISTINCT NULLIF(btrim(v."strengthText"),'') AS value
            FROM matched v
            WHERE v."groupKey"=g."groupKey" AND NULLIF(btrim(v."strengthText"),'') IS NOT NULL
            ORDER BY value LIMIT 8
          ) s
        ) AS strengths,
        ARRAY(
          SELECT f.value FROM (
            SELECT DISTINCT NULLIF(btrim(v."dosageForm"),'') AS value
            FROM matched v
            WHERE v."groupKey"=g."groupKey" AND NULLIF(btrim(v."dosageForm"),'') IS NOT NULL
            ORDER BY value
          ) f
        ) AS "dosageForms",
        ARRAY(
          SELECT mfg.value FROM (
            SELECT DISTINCT NULLIF(btrim(v.manufacturer),'') AS value
            FROM matched v
            WHERE v."groupKey"=g."groupKey" AND NULLIF(btrim(v.manufacturer),'') IS NOT NULL
            ORDER BY value LIMIT 3
          ) mfg
        ) AS "sampleManufacturers"
      FROM grouped g
      ORDER BY g."relevanceRank" ASC,g."variantCount" DESC,g."groupKey" ASC
      LIMIT ${input.limit} OFFSET ${(input.page-1)*input.limit}
    `),
    p.$queryRaw<Array<{count:bigint}>>(Prisma.sql`${cte} SELECT count(DISTINCT m."groupKey") AS count FROM matched m`),
    p.$queryRaw<Array<{value:string;count:number}>>(Prisma.sql`
      ${cte}
      SELECT value,count(*)::int AS count
      FROM (SELECT NULLIF(btrim(m."dosageForm"),'') AS value FROM matched m) facet
      WHERE value IS NOT NULL
      GROUP BY value
      ORDER BY count(*) DESC,value ASC
      LIMIT 12
    `),
    p.$queryRaw<Array<{value:string;count:number}>>(Prisma.sql`
      ${cte}
      SELECT value,count(*)::int AS count
      FROM (SELECT NULLIF(btrim(m.manufacturer),'') AS value FROM matched m) facet
      WHERE value IS NOT NULL
      GROUP BY value
      ORDER BY count(*) DESC,value ASC
      LIMIT 12
    `)
  ]);
  const totalGroups=Number(countRows[0]?.count??0);
  return {
    items,
    totalGroups,
    pagination:{page:input.page,limit:input.limit,total:totalGroups,totalPages:Math.ceil(totalGroups/input.limit)},
    facets:{dosageForms:dosageRows,manufacturers:manufacturerRows},
    catalog:catalogMeta(version)
  };
}

export async function listDrugGroupVariants(params:URLSearchParams) {
  const input=parseDrugGroupVariantParams(params);
  const version=await catalogVersion();
  const normalizedGroupKey=normalizeDrugGroupKey(input.name);
  const conditions=[Prisma.sql`d."dataVersionId"=${version.id} AND d."isActive"=true AND ${groupKeySql(Prisma.sql`d.name`)}=${normalizedGroupKey}`];
  if(input.dosageForm) conditions.push(Prisma.sql`strpos(${folded(Prisma.sql`d."dosageForm"`)},${fold(input.dosageForm)})>0`);
  if(input.strength) conditions.push(Prisma.sql`strpos(${folded(Prisma.sql`d."strengthText"`)},${fold(input.strength)})>0`);
  if(input.manufacturer) conditions.push(Prisma.sql`strpos(${folded(Prisma.sql`d.manufacturer`)},${fold(input.manufacturer)})>0`);
  const where=Prisma.join(conditions,' AND ');
  const p=db();
  const [items,countRows]=await Promise.all([
    p.$queryRaw<ListRow[]>(Prisma.sql`
      SELECT d.id,d.code,d.name,d."registrationNumber",d."strengthText",d."dosageForm",d.manufacturer,d.country,
        d."ingredientTextRaw",d."ingredientMappingStatus"::text AS "ingredientMappingStatus",d."isExpired",d."isWithdrawn"
      FROM drugs d WHERE ${where}
      ORDER BY d.manufacturer NULLS LAST,d."strengthText" NULLS LAST,d."dosageForm" NULLS LAST,d."registrationNumber" NULLS LAST,d.id
      LIMIT ${input.limit} OFFSET ${(input.page-1)*input.limit}
    `),
    p.$queryRaw<Array<{count:bigint}>>(Prisma.sql`SELECT count(*) AS count FROM drugs d WHERE ${where}`)
  ]);
  const total=Number(countRows[0]?.count??0);
  return {
    groupKey:normalizedGroupKey,
    displayName:items[0]?.name?normalizeDrugGroupName(items[0].name):normalizeDrugGroupName(input.name),
    items,
    pagination:{page:input.page,limit:input.limit,total,totalPages:Math.ceil(total/input.limit)},
    catalog:catalogMeta(version)
  };
}

export async function searchDrugs(params: URLSearchParams) {
  const input = parseDrugSearchParams(params);
  const version = await catalogVersion();
  if(input.grouped==='1') return searchDrugGroups(version,input);
  const {where,q}=buildDrugSearchWhere(version.id,input);
  const cte=matchedDrugsCte(where,version.id,q);
  const p = db();
  const [items, counts] = await Promise.all([
    p.$queryRaw<ListRow[]>(Prisma.sql`${cte}
      SELECT m.id,m.code,m.name,m."registrationNumber",m."strengthText",m."dosageForm",m.manufacturer,m.country,
        m."ingredientTextRaw",m."ingredientMappingStatus",m."isExpired",m."isWithdrawn"
      FROM matched m
      JOIN ranked_groups r ON r."groupKey"=m."groupKey"
      LEFT JOIN all_group_popularity popularity ON popularity."groupKey"=m."groupKey"
      ORDER BY r."relevanceRank" ASC,popularity.popularity DESC,m."groupKey" ASC,m.name ASC,m.id ASC
      LIMIT ${input.limit} OFFSET ${(input.page - 1) * input.limit}`),
    p.$queryRaw<{ count: bigint }[]>(Prisma.sql`SELECT count(*) AS count FROM drugs d WHERE ${where}`)
  ]);
  const total = Number(counts[0]?.count ?? 0);

  if (total === 0 && q.length >= 3) {
    const entries = await getFuzzyCatalogEntries(version.id,input.q);
    const fuzzyMatches = rankFuzzyCatalogEntries(input.q, entries, {
      dosageForm: input.dosageForm,
      strength:input.strength,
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

export async function relatedDrugs(){

  throw new ApiError(

    410,

    'FEATURE_REMOVED',

    'Related drug suggestions are outside the project scope'
  );
}
