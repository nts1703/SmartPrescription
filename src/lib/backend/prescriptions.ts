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
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s => { const d = new Date(s+'T00:00:00.000Z'); return !isNaN(d.getTime()) && d.toISOString().slice(0,10)===s; });
const optionalDate = dateOnly.nullable().optional();
const meta = z.object({ title: optionalText(200), hospitalName: optionalText(200), doctorName: optionalText(150), prescriptionDate: optionalDate });
export const createSchema = meta.extend({ profileId: idSchema }).strict();
export const profileSchema = z.object({ name: z.string().trim().min(1).max(100), relation: optionalText(60), birthDate: optionalDate }).strict();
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
  return {...rest,imageUrl:imageKey
    ? isGuestOwner(userId)
      ? `/api/guest/prescriptions/${id}/image`
      : `/api/prescriptions/${id}/image`
    : null,ocr:ocrResults[0]??null};
}
export async function getOwnedRevision(userId:PrescriptionOwner,id:string) {
  const p=await db().prescription.findFirst({where:owned(userId,id),select:{id:true,revision:true,status:true,imageKey:true,_count:{select:{items:true}}}});
  if(!p) throw new ApiError(404,'PRESCRIPTION_NOT_FOUND','Không tìm thấy đơn thuốc'); return p;
}
export async function listProfiles(userId:string) {return db().profile.findMany({where:{userId},select:{id:true,name:true,relation:true,birthDate:true},orderBy:{createdAt:'asc'}});}
export async function createProfile(userId:string,input:z.infer<typeof profileSchema>) {return db().profile.create({data:{userId,name:input.name,relation:input.relation,birthDate:dateValue(input.birthDate)},select:{id:true,name:true,relation:true,birthDate:true}});}
const listSchema=z.object({page:z.coerce.number().int().min(1).max(1000).default(1),limit:z.coerce.number().int().min(1).max(50).default(20),profileId:idSchema.optional(),status:z.enum(['DRAFT','CONFIRMED','ANALYZED']).optional()});
export async function listPrescriptions(userId:string,params:URLSearchParams){
  const q=listSchema.parse(Object.fromEntries(params));
  const where={profile:{userId},profileId:q.profileId,status:q.status};
  const [items,total]=await Promise.all([db().prescription.findMany({where,select:{id:true,profileId:true,title:true,prescriptionDate:true,hospitalName:true,status:true,revision:true,createdAt:true,updatedAt:true,_count:{select:{items:true}}},orderBy:[{createdAt:'desc'},{id:'desc'}],skip:(q.page-1)*q.limit,take:q.limit}),db().prescription.count({where})]);
  return {items,pagination:{page:q.page,limit:q.limit,total,totalPages:Math.ceil(total/q.limit)}};
}
export async function createPrescription(userId:string,input:z.infer<typeof createSchema>){
  const p=await db().profile.findFirst({where:{id:input.profileId,userId},select:{id:true}}); if(!p) throw new ApiError(404,'PROFILE_NOT_FOUND','Không tìm thấy hồ sơ');
  const created=await db().prescription.create({data:{...input,prescriptionDate:dateValue(input.prescriptionDate)},select:{id:true}}); return getPrescription(userId,created.id);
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
  });
  return getPrescription(userId,id);
}
