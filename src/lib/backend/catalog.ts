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
  if (q) conditions.push(Prisma.sql`(strpos(${name}, ${q}) > 0 OR strpos(${registration}, ${q}) > 0 OR strpos(${oldRegistration}, ${q}) > 0 OR strpos(${ingredient}, ${q}) > 0)`);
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
  return { items, pagination: { page: input.page, limit: input.limit, total, totalPages: Math.ceil(total / input.limit) }, catalog: catalogMeta(version) };
}
function publicUrl(value: string | null) { try { const u = new URL(value ?? ''); return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password ? u.href : null; } catch { return null; } }
export async function drugDetail(id: string) {
  if (!id || id.length > 100) throw new ApiError(404, 'DRUG_NOT_FOUND', 'Không tìm thấy thuốc');
  const version = await catalogVersion();
  const item = await db().drug.findFirst({ where: { id, dataVersionId: version.id, isActive: true }, select: { ...listFields, route: true, packaging: true, registrationCompany: true, previousRegistrationNumber: true, registrationDate: true, registrationExpiryDate: true,
    source: { select: { name: true, publisher: true, url: true, citation: true } },
    ingredients: { select: { id: true, ingredientNameRaw: true, substanceForm: true, mappingStatus: true, ingredient: { select: { id: true, name: true } } }, orderBy: { id: 'asc' } },
    documents: { select: { id: true, documentType: true, title: true, url: true }, orderBy: { id: 'asc' } },
    clinicalInformation: { where: { reviewStatus: 'VERIFIED' }, select: { indications: true, contraindications: true, adverseEffects: true, warnings: true, dosageInstructions: true, reviewStatus: true }, take: 10 }
  } });
  if (!item) throw new ApiError(404, 'DRUG_NOT_FOUND', 'Không tìm thấy thuốc');
  return { ...item, source: { ...item.source, url: publicUrl(item.source.url) }, documents: item.documents.map(d => ({ ...d, url: publicUrl(d.url) })), catalog: catalogMeta(version) };
}
export async function relatedDrugs(id: string) {
  const version = await catalogVersion();
  const p = db();
  const drug = await p.drug.findFirst({ where: { id, dataVersionId: version.id, isActive: true }, select: { id: true, ingredientMappingStatus: true, ingredients: { where: { mappingStatus: 'VERIFIED' }, select: { ingredientId: true } } } });
  if (!drug) throw new ApiError(404, 'DRUG_NOT_FOUND', 'Không tìm thấy thuốc');
  const ids = drug.ingredients.map(x => x.ingredientId);
  const items = drug.ingredientMappingStatus === 'VERIFIED' && ids.length ? await p.drug.findMany({ where: { id: { not: id }, dataVersionId: version.id, isActive: true, ingredientMappingStatus: 'VERIFIED', ingredients: { some: { ingredientId: { in: ids }, mappingStatus: 'VERIFIED' } } }, select: listFields, orderBy: [{ name: 'asc' }, { id: 'asc' }], take: 20 }) : [];
  return { items, status: drug.ingredientMappingStatus === 'VERIFIED' && ids.length ? 'REVIEWED_LINKS_ONLY' : 'INSUFFICIENT_VERIFIED_DATA', catalog: catalogMeta(version), notice: 'Chỉ là thuốc có chung hoạt chất đã xác minh, không phải thuốc thay thế tương đương.' };
}
