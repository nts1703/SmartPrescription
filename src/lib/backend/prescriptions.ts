import { z } from 'zod';
import { Prisma } from '@/generated/prisma/client';
import { db } from './db';
import { ApiError, expectedRequestOrigin } from './http';
import { catalogVersion } from './catalog';
import {
  ownedPrescriptionWhere,
  isGuestOwner,
  type PrescriptionOwner
} from './prescription-access';

export const idSchema = z.string().min(1).max(120).regex(/^[A-Za-z0-9_-]+$/);
export const revisionSchema = z.number().int().min(1).max(2147483646);
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();

function isCalendarDateYmd(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00.000Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function todayInVietnamYmd(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(now);
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function isValidBirthDate(s: string, todayYmd = todayInVietnamYmd()): boolean {
  if (!isCalendarDateYmd(s)) return false;
  return s >= '1900-01-01' && s <= todayYmd;
}

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isCalendarDateYmd);
const optionalDate = dateOnly.nullable().optional();

const birthDateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày sinh phải có định dạng YYYY-MM-DD')
  .refine(isCalendarDateYmd, 'Ngày sinh không tồn tại trên lịch')
  .refine(s => s >= '1900-01-01', 'Ngày sinh không hợp lệ (trước năm 1900)')
  .refine(s => s <= todayInVietnamYmd(), 'Ngày sinh không được lớn hơn ngày hiện tại');

const optionalBirthDate = birthDateOnly.nullable().optional();

export const PROFILE_RELATIONS = [
  'SELF',
  'PARENT',
  'CHILD',
  'SPOUSE',
  'SIBLING',
  'OTHER'
] as const;

export type ProfileRelation = (typeof PROFILE_RELATIONS)[number];

const RELATION_ALIASES: Record<string, ProfileRelation> = {
  self: 'SELF',
  'ban than': 'SELF',
  'bản thân': 'SELF',
  'chinh minh': 'SELF',
  'chính mình': 'SELF',
  toi: 'SELF',
  'tôi': 'SELF',
  parent: 'PARENT',
  bo: 'PARENT',
  'bố': 'PARENT',
  me: 'PARENT',
  'mẹ': 'PARENT',
  cha: 'PARENT',
  ba: 'PARENT',
  'má': 'PARENT',
  'bo me': 'PARENT',
  'bố mẹ': 'PARENT',
  'cha me': 'PARENT',
  'cha mẹ': 'PARENT',
  ong: 'PARENT',
  'ông': 'PARENT',
  'bà': 'PARENT',
  'phu huynh': 'PARENT',
  'phụ huynh': 'PARENT',
  child: 'CHILD',
  con: 'CHILD',
  'con trai': 'CHILD',
  'con gai': 'CHILD',
  'con gái': 'CHILD',
  be: 'CHILD',
  'bé': 'CHILD',
  'em be': 'CHILD',
  'em bé': 'CHILD',
  spouse: 'SPOUSE',
  vo: 'SPOUSE',
  'vợ': 'SPOUSE',
  chong: 'SPOUSE',
  'chồng': 'SPOUSE',
  'vo chong': 'SPOUSE',
  'vợ chồng': 'SPOUSE',
  sibling: 'SIBLING',
  anh: 'SIBLING',
  chi: 'SIBLING',
  'chị': 'SIBLING',
  em: 'SIBLING',
  'anh chi em': 'SIBLING',
  'anh chị em': 'SIBLING',
  'anh/chi/em': 'SIBLING',
  'anh/chị/em': 'SIBLING',
  other: 'OTHER',
  khac: 'OTHER',
  'khác': 'OTHER',
  'nguoi than': 'OTHER',
  'người thân': 'OTHER'
};

export function normalizeProfileRelation(value: string): ProfileRelation | null {
  const key = value.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');
  return Object.prototype.hasOwnProperty.call(RELATION_ALIASES, key)
    ? RELATION_ALIASES[key]
    : null;
}

export function isValidProfileName(value: string): boolean {
  const trimmed = value.normalize('NFC').trim();
  if (trimmed.length < 1 || trimmed.length > 100) return false;
  return /\p{L}/u.test(trimmed) && /^[\p{L}\s'.-]+$/u.test(trimmed);
}

const profileNameSchema = z
  .string()
  .trim()
  .normalize('NFC')
  .min(1, 'Tên hồ sơ không được để trống')
  .max(100, 'Tên hồ sơ tối đa 100 ký tự')
  .refine(
    isValidProfileName,
    'Tên hồ sơ chỉ được chứa chữ cái, khoảng trắng và dấu nối tên hợp lệ'
  );

const profileRelationSchema = z
  .string()
  .trim()
  .max(60, 'Mối quan hệ tối đa 60 ký tự')
  .transform((val, ctx) => {
    if (val === '') return null;
    const normalized = normalizeProfileRelation(val);
    if (!normalized) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'Mối quan hệ không hợp lệ (chấp nhận: SELF, PARENT, CHILD, SPOUSE, SIBLING, OTHER hoặc tên quan hệ tiếng Việt tương ứng)'
      });
      return z.NEVER;
    }
    return normalized;
  })
  .nullable()
  .optional();

const meta = z.object({ title: optionalText(200), hospitalName: optionalText(200), doctorName: optionalText(150), prescriptionDate: optionalDate });
export const createSchema = meta.extend({
  profileId: idSchema,
  defaultUsageStatus: z.enum(['ACTIVE','STOPPED','COMPLETED']).default('ACTIVE')
}).strict();
export const profileSchema = z.object({
  name: profileNameSchema,
  relation: profileRelationSchema,
  birthDate: optionalBirthDate
}).strict();
// Decimal values must be explicitly entered by the user. No OCR dosage inference.
const dec = (digits: number, scale: number) => z.union([z.string(), z.number()]).transform(String).refine(v => new RegExp(`^\\d{1,${digits-scale}}(?:\\.\\d{1,${scale}})?$`).test(v) && Number(v)>0).nullable().optional();
const itemSchema = z.object({ drugId: idSchema.nullable().optional(), drugName: z.string().trim().min(1).max(300), drugNameRaw: optionalText(500), strengthText: optionalText(300), dosageForm: optionalText(150), route: optionalText(150), dosePerIntake: dec(14,6), doseUnit: optionalText(80), frequencyPerDay: dec(10,4), durationDays: z.number().int().min(1).max(3650).nullable().optional(), quantity: dec(14,4), quantityUnit: optionalText(80), usageText: optionalText(1000),
    usageStatus:z.enum([
      'ACTIVE',
      'STOPPED',
      'COMPLETED',
      'UNKNOWN'
    ]).default('UNKNOWN')
  }).strict();
export const patchSchema = meta.extend({ revision: revisionSchema, items: z.array(itemSchema).max(100) }).strict();
export const confirmSchema = z.object({ revision: revisionSchema, reviewed: z.literal(true) }).strict();
export function checkOrigin(r: Request) { const origin = r.headers.get('origin'); if (origin && origin !== expectedRequestOrigin(r)) throw new ApiError(403,'ORIGIN_DENIED','Nguồn yêu cầu không hợp lệ'); }
export async function boundedBody(r: Request, max: number) {
  checkOrigin(r);
  const size = r.headers.get('content-length');
  if (size !== null && Number(size)>max) throw new ApiError(413,'BODY_TOO_LARGE','Nội dung quá lớn');
  const reader = r.body?.getReader(); if (!reader) throw new ApiError(400,'BODY_REQUIRED','Thiếu nội dung');
  const chunks: Uint8Array[]=[]; let n=0;
  try { for (;;) { const {done,value}=await reader.read(); if(done) break; n+=value.byteLength; if(n>max) { await reader.cancel(); throw new ApiError(413,'BODY_TOO_LARGE','Nội dung quá lớn'); } chunks.push(value); } } finally { reader.releaseLock(); }
  return Buffer.concat(chunks,n);
}
export async function prescriptionJson(r: Request) {
  if (r.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json') throw new ApiError(415,'UNSUPPORTED_TYPE','Yêu cầu JSON');
  const buf=await boundedBody(r,256*1024);
  try { return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf)) as unknown; } catch { throw new ApiError(400,'INVALID_JSON','JSON không hợp lệ'); }
}
function dateValue(s: string|null|undefined) { return s===undefined?undefined:s===null?null:new Date(s+'T00:00:00.000Z'); }
const owned = (
  userId: PrescriptionOwner,
  id: string
) => ownedPrescriptionWhere(userId,id);
const detailSelect = { id:true, profileId:true, title:true, prescriptionDate:true, hospitalName:true, doctorName:true, imageKey:true, status:true, revision:true, confirmedAt:true, confirmedRevision:true, createdAt:true, updatedAt:true, items:{orderBy:[{sortOrder:'asc'},{id:'asc'}],select:{id:true,drugId:true,drugName:true,drugNameRaw:true,strengthText:true,dosageForm:true,route:true,dosePerIntake:true,doseUnit:true,frequencyPerDay:true,durationDays:true,quantity:true,quantityUnit:true,usageText:true,matchStatus:true,matchScore:true,isConfirmed:true,usageStatus:true,sortOrder:true}}, ocrResults:{orderBy:[{createdAt:'desc'},{id:'desc'}],take:1,select:{id:true,status:true,rawText:true,extractedFields:true,confidence:true,processingMs:true,errorCode:true,createdAt:true}} } satisfies Prisma.PrescriptionSelect;
// Prisma expects mutable arrays in some client versions; use a typed select, not an as-const tuple.
export async function getPrescription(userId:PrescriptionOwner,id:string) {
  const p=await db().prescription.findFirst({where:owned(userId,id),select:detailSelect});
  if(!p) throw new ApiError(404,'PRESCRIPTION_NOT_FOUND','Không tìm thấy đơn thuốc');
  const {imageKey,ocrResults,...rest}=p;
  return {
    ...rest,
    imageUrl:
      imageKey && !isGuestOwner(userId)
        ? `/api/prescriptions/${id}/image`
        : null,
    ocr: ocrResults[0] ?? null,
  };
}
export async function getOwnedRevision(userId:PrescriptionOwner,id:string) {
  const p=await db().prescription.findFirst({where:owned(userId,id),select:{id:true,profileId:true,revision:true,status:true,imageKey:true,_count:{select:{items:true}}}});
  if(!p) throw new ApiError(404,'PRESCRIPTION_NOT_FOUND','Không tìm thấy đơn thuốc'); return p;
}
export async function createProfile(userId:string,input:z.infer<typeof profileSchema>) {return db().profile.create({data:{userId,name:input.name,relation:input.relation,birthDate:dateValue(input.birthDate)},select:{id:true,name:true,relation:true,birthDate:true}});}
export const PRESCRIPTION_STATUSES = ['DRAFT','CONFIRMED','ANALYZED'] as const;
export const ALERT_LEVELS = ['RED','YELLOW','GREEN','UNKNOWN'] as const;
const listSchema=z.object({
  page:z.coerce.number().int().min(1).max(1000).default(1),
  limit:z.coerce.number().int().min(1).max(50).default(20),
  q:z.string().trim().max(200).default(''),
  profileId:idSchema.optional(),
  status:z.enum(PRESCRIPTION_STATUSES).optional(),
  riskLevel:z.enum(ALERT_LEVELS).optional(),
  fromDate:dateOnly.optional(),
  toDate:dateOnly.optional(),
  sort:z.enum(['newest','oldest','most_items']).default('newest')
}).superRefine((value,ctx)=>{
  if(value.fromDate&&value.toDate&&value.fromDate>value.toDate) ctx.addIssue({code:z.ZodIssueCode.custom,path:['toDate'],message:'toDate must be on or after fromDate'});
});
export function parsePrescriptionListQuery(params:URLSearchParams) { return listSchema.parse(Object.fromEntries(params)); }
function nextUtcDate(date:string) {
  const value=new Date(date+'T00:00:00.000Z');
  value.setUTCDate(value.getUTCDate()+1);
  return value;
}
export async function listPrescriptions(userId:string,params:URLSearchParams){
  const q=parsePrescriptionListQuery(params);
  const predicates:Prisma.PrescriptionWhereInput[]=[];
  if(q.q) predicates.push({OR:[
    {hospitalName:{contains:q.q,mode:'insensitive'}},
    {doctorName:{contains:q.q,mode:'insensitive'}},
    {title:{contains:q.q,mode:'insensitive'}},
    {ocrResults:{some:{rawText:{contains:q.q,mode:'insensitive'}}}},
    {profile:{is:{name:{contains:q.q,mode:'insensitive'}}}},
    {items:{some:{OR:[
      {drugName:{contains:q.q,mode:'insensitive'}},
      {drugNameRaw:{contains:q.q,mode:'insensitive'}},
      {drug:{is:{name:{contains:q.q,mode:'insensitive'}}}}
    ]}}}
  ]});
  if(q.fromDate||q.toDate) {
    const dateRange={
      ...(q.fromDate?{gte:new Date(q.fromDate+'T00:00:00.000Z')}:{}),
      ...(q.toDate?{lt:nextUtcDate(q.toDate)}:{})
    };
    predicates.push({OR:[{prescriptionDate:dateRange},{createdAt:dateRange}]});
  }
  let where:Prisma.PrescriptionWhereInput={
    profile:{userId},
    ...(q.profileId?{profileId:q.profileId}:{}),
    ...(q.status?{status:q.status}:{}),
    ...(predicates.length?{AND:predicates}:{})
  };
  const p=db();
  if(q.riskLevel) {
    const matching=await p.$queryRaw<Array<{id:string}>>(Prisma.sql`
      SELECT p.id
      FROM prescriptions p
      JOIN profiles pr ON pr.id=p."profileId"
      JOIN LATERAL (
        SELECT ar."highestLevel"::text AS level
        FROM analysis_results ar
        WHERE ar."prescriptionId"=p.id
        ORDER BY ar."createdAt" DESC,ar.id DESC LIMIT 1
      ) latest ON TRUE
      WHERE pr."userId"=${userId} AND latest.level=${q.riskLevel}
    `);
    where={AND:[where,{id:{in:matching.map(row=>row.id)}}]};
  }
  const orderBy:Prisma.PrescriptionOrderByWithRelationInput[]=q.sort==='most_items'
    ? [{items:{_count:'desc'}},{createdAt:'desc'},{id:'desc'}]
    : q.sort==='oldest'?[{createdAt:'asc'},{id:'asc'}]:[{createdAt:'desc'},{id:'desc'}];
  const [rows,total]=await Promise.all([
    p.prescription.findMany({
      where,
      select:{
        id:true,profileId:true,title:true,prescriptionDate:true,hospitalName:true,status:true,revision:true,createdAt:true,updatedAt:true,
        _count:{select:{items:true}},
        items:{orderBy:[{sortOrder:'asc'},{id:'asc'}],take:4,select:{drugName:true,drugNameRaw:true,drug:{select:{name:true}}}},
        analysisResults:{orderBy:[{createdAt:'desc'},{id:'desc'}],take:1,select:{highestLevel:true,alerts:{where:{level:{in:['RED','YELLOW']}},select:{id:true}}}}
      },
      orderBy,skip:(q.page-1)*q.limit,take:q.limit
    }),
    p.prescription.count({where})
  ]);
  const items=rows.map(({items:prescriptionItems,analysisResults,...prescription})=>{
    const latest=analysisResults[0];
    const itemNamesPreview=prescriptionItems.map(item=>item.drug?.name?.trim()||item.drugName.trim()||item.drugNameRaw?.trim()||'').filter(Boolean).slice(0,4);
    return {...prescription,itemNamesPreview,latestRiskLevel:latest?.highestLevel??null,latestAlertCount:latest?.alerts.length??0};
  });
  return {items,pagination:{page:q.page,limit:q.limit,total,totalPages:Math.ceil(total/q.limit)}};
}
export async function createPrescription(userId:string,input:z.input<typeof createSchema>){
  const p=await db().profile.findFirst({where:{id:input.profileId,userId},select:{id:true}}); if(!p) throw new ApiError(404,'PROFILE_NOT_FOUND','Không tìm thấy hồ sơ');
  const {defaultUsageStatus: _defaultUsageStatus,...metadata}=input;
  const created=await db().prescription.create({data:{...metadata,prescriptionDate:dateValue(input.prescriptionDate)},select:{id:true}});
  return getPrescription(userId,created.id);
}
export const addProfileMedicationSchema=z.object({
  drugId:idSchema,
  strengthText:optionalText(300),
  dosePerIntake:dec(14,6),
  doseUnit:optionalText(80),
  frequencyPerDay:dec(10,4),
  usageText:optionalText(1000)
}).strict();
export async function addProfileMedication(userId:string,profileId:string,input:z.infer<typeof addProfileMedicationSchema>){
  const version=await catalogVersion();
  const [profile,drug]=await Promise.all([
    db().profile.findFirst({where:{id:profileId,userId},select:{id:true}}),
    db().drug.findFirst({where:{id:input.drugId,dataVersionId:version.id,isActive:true},select:{id:true,name:true}})
  ]);
  if(!profile) throw new ApiError(404,'PROFILE_NOT_FOUND','Không tìm thấy hồ sơ');
  if(!drug) throw new ApiError(400,'INVALID_DRUG_ID','Thuốc không thuộc danh mục hiện tại');
  const created=await db().prescription.create({data:{
    profileId,title:'Thuốc thêm từ tra cứu',status:'CONFIRMED',revision:1,confirmedRevision:1,confirmedAt:new Date(),
    items:{create:{drugId:drug.id,drugName:drug.name,drugNameRaw:drug.name,strengthText:input.strengthText??null,
      dosePerIntake:input.dosePerIntake??null,doseUnit:input.doseUnit??null,frequencyPerDay:input.frequencyPerDay??null,
      usageText:input.usageText??null,isConfirmed:true,usageStatus:'ACTIVE',matchStatus:'MANUAL',sortOrder:0}}
  },select:{id:true}});
  return getPrescription(userId,created.id);
}
// Optimistic concurrency: update the row before mutating items, in the same transaction.
export async function claimRevision(tx:Prisma.TransactionClient,userId:PrescriptionOwner,id:string,revision:number,data:Prisma.PrescriptionUpdateManyMutationInput,requireDraft=false){
  const result=await tx.prescription.updateMany({where:{...owned(userId,id),revision,...(requireDraft?{status:'DRAFT' as const}:{})},data});
  if(result.count!==1) throw new ApiError(409,'REVISION_CONFLICT','Đơn thuốc đã thay đổi; hãy tải lại dữ liệu');
}
export async function patchPrescription(userId:PrescriptionOwner,id:string,input:z.infer<typeof patchSchema>){
  const current=await getOwnedRevision(userId,id); if(current.revision!==input.revision) throw new ApiError(409,'REVISION_CONFLICT','Đơn thuốc đã thay đổi');
  const ids=[...new Set(input.items.flatMap(x=>x.drugId?[x.drugId]:[]))];
  const drugs=ids.length?await db().drug.findMany({where:{id:{in:ids},dataVersionId:(await catalogVersion()).id,isActive:true},select:{id:true,name:true}}):[];
  const lookup=new Map(drugs.map(d=>[d.id,d.name])); if(lookup.size!==ids.length) throw new ApiError(400,'INVALID_DRUG_ID','Có thuốc không thuộc danh mục hiện tại');
  const items:Prisma.PrescriptionItemCreateManyInput[]=input.items.map((x,i)=>({...x,drugName:x.drugId?lookup.get(x.drugId)!:x.drugName,drugNameRaw:x.drugNameRaw??x.drugName,prescriptionId:id,sortOrder:i,matchStatus:x.drugId?'MANUAL':'UNMATCHED',isConfirmed:false}));
  await db().$transaction(async tx=>{
    await claimRevision(tx,userId,id,input.revision,{title:input.title,hospitalName:input.hospitalName,doctorName:input.doctorName,prescriptionDate:dateValue(input.prescriptionDate),revision:{increment:1},status:'DRAFT',confirmedAt:null,confirmedRevision:null});
    await tx.prescriptionItem.deleteMany({where:{prescriptionId:id}}); if(items.length) await tx.prescriptionItem.createMany({data:items});
  });
  return getPrescription(userId,id);
}
export async function confirmPrescription(userId:PrescriptionOwner,id:string,input:z.infer<typeof confirmSchema>){
  const current=await getOwnedRevision(userId,id); if(current.revision!==input.revision||current.status!=='DRAFT') throw new ApiError(409,'REVISION_CONFLICT','Đơn thuốc không còn ở bản nháp này');
  if(!current._count.items) throw new ApiError(400,'EMPTY_PRESCRIPTION','Cần ít nhất một dòng thuốc');
  await db().$transaction(async tx=>{
    await claimRevision(tx,userId,id,input.revision,{status:'CONFIRMED',confirmedAt:new Date(),confirmedRevision:input.revision},true);
    await tx.prescriptionItem.updateMany({where:{prescriptionId:id},data:{isConfirmed:true}});
    if(!isGuestOwner(userId)&&current.profileId) await tx.prescriptionItem.updateMany({where:{prescriptionId:id,usageStatus:'UNKNOWN'},data:{usageStatus:'ACTIVE'}});
  });
  return getPrescription(userId,id);
}
