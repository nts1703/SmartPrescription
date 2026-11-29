import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { Prisma } from '@/generated/prisma/client';
import { db } from './db';
import { ApiError } from './http';
import { catalogVersion } from './catalog';
import { boundedBody, claimRevision, getOwnedRevision, getPrescription, revisionSchema } from './prescriptions';
import { limit } from './password';
const shared = globalThis as typeof globalThis & { spOcrBusy?: boolean };
const imageDir=()=>path.join(process.cwd(),'data','private','prescription-images');
const imagePath=(key:string)=> {if(!/^[a-f0-9-]{36}\.jpg$/.test(key)) throw new ApiError(404,'IMAGE_NOT_FOUND','Không tìm thấy ảnh'); return path.join(imageDir(),key);};
const resultSchema=z.object({text:z.string().max(40000),confidence:z.number().min(0).max(100).nullable(),width:z.number().int().positive(),height:z.number().int().positive(),engineVersion:z.string().max(40),adaptive:z.object({
  selected:z.string().max(80),
  angle:z.number().min(-15).max(15),
  projectionAngle:z.number().min(-15).max(15),
  projectionGain:z.number().nonnegative(),
  targetSize:z.number().int().positive().max(2400),
  attempts:z.number().int().min(1).max(20)
})});
function recognize(input:Buffer,key:string):Promise<z.infer<typeof resultSchema>> {
  return new Promise((resolve,reject)=>{
    const env={...process.env};delete env.DATABASE_URL;delete env.AUTH_SECRET;delete env.NEXTAUTH_SECRET;
    const child=spawn(process.execPath,[path.join(process.cwd(),'scripts','ocr-worker-v2.mjs'),imagePath(key)],{cwd:process.cwd(),env,windowsHide:true,stdio:['pipe','pipe','pipe']});
    let output='',size=0,failed=false;
    const timer=setTimeout(()=>{failed=true;child.kill();},180000);
    child.stdout.setEncoding('utf8'); child.stdout.on('data',(chunk:string)=>{size+=Buffer.byteLength(chunk);if(size>256*1024){failed=true;child.kill();}else output+=chunk;});
    // Do not store raw OCR output or stack traces in server logs.
    child.stderr.resume(); child.stdin.on('error',()=>{});
    child.on('error',()=>{clearTimeout(timer);reject(new ApiError(503,'OCR_WORKER_FAILED','Không thể khởi động OCR'));});
    child.on('close',code=>{clearTimeout(timer);if(code!==0||failed){reject(new ApiError(422,'OCR_FAILED','Không đọc được ảnh hoặc OCR quá thời gian; kiểm tra ảnh và gói ngôn ngữ'));return;}try{resolve(resultSchema.parse(JSON.parse(output)));}catch{reject(new ApiError(422,'OCR_OUTPUT_INVALID','Kết quả OCR không hợp lệ'));}});
    child.stdin.end(input);
  });
}
const norm=(s:string)=>s.normalize('NFC').trim().toLowerCase().replace(/\s+/g,' ');
// Only propose exact names from the start of a numbered line or a line with a strength.
// Unmatched numbered lines are retained for manual review, not asserted to be medicines.
export function candidateLines(text:string){
  return text.split(/\r?\n/).map((raw,i)=>{const line=raw.trim(); const numbered=/^\s*\d{1,3}[.)]\s+/.test(line); const clean=line.replace(/^\s*\d{1,3}[.)]\s+/,'').trim(); return {lineNumber:i+1,raw:line.slice(0,500),clean,numbered};})
    .filter(x=>x.clean.length>1&&x.clean.length<=500&&(x.numbered||/\b\d+(?:[.,]\d+)?\s*(?:mg|mcg|g|ml|iu)\b/i.test(x.clean))&&!/^(?:ngày|tên bệnh|chẩn đoán|địa chỉ|bệnh viện|đơn thuốc|hướng dẫn|liều dùng|số lượng|uống|tiêm|sáng|trưa|chiều|tối)\b/iu.test(x.clean)).slice(0,50);
}
async function extract(text:string,id:string){
  const lines=candidateLines(text); const version=await catalogVersion();
  const prefixes=lines.map(l=>{const words=norm(l.clean).split(' ').slice(0,12);return words.map((_,i)=>words.slice(0,i+1).join(' ')).reverse();});
  const keys=[...new Set(prefixes.flat())];
  const rows=keys.length?await db().drug.findMany({where:{dataVersionId:version.id,isActive:true,nameNormalized:{in:keys}},select:{id:true,name:true,nameNormalized:true,registrationNumber:true,strengthText:true}}):[];
  const lookup=new Map<string,typeof rows>();for(const d of rows){const group=lookup.get(d.nameNormalized)??[];group.push(d);lookup.set(d.nameNormalized,group);}
  const items:Prisma.PrescriptionItemCreateManyInput[]=[];
  const suggestions=lines.map((l,i)=>{
    const matched=prefixes[i].find(k=>lookup.has(k)); const candidates=matched?lookup.get(matched)!:[];
    // Do not select a registration/product automatically even on a unique name prefix:
    // the strength and formulation in the OCR line may differ.
    const include=l.numbered||candidates.length>0;
    if(include)items.push({prescriptionId:id,drugNameRaw:l.raw,drugName:l.clean.slice(0,300),matchStatus:'UNMATCHED',isConfirmed:false,sortOrder:items.length});
    return {lineNumber:l.lineNumber,raw:l.raw,matchedPrefix:matched??null,candidateCount:candidates.length,candidates:candidates.slice(0,10).map(d=>({id:d.id,name:d.name,registrationNumber:d.registrationNumber,strengthText:d.strengthText})),includedAsDraft:include};
  });
  return {items,suggestions,version:version.version};
}
export async function runPrescriptionOcr(request:Request,userId:string,id:string){
  const current=await getOwnedRevision(userId,id);
  const query=new URL(request.url).searchParams;
  const revision=revisionSchema.parse(Number(query.get('revision')));
  if(current.revision!==revision||current.status!=='DRAFT') throw new ApiError(409,'REVISION_CONFLICT','Chỉ OCR bản nháp hiện tại');
  if(current._count.items>0&&query.get('replace')!=='1')throw new ApiError(409,'REPLACE_CONFIRMATION_REQUIRED','Cần xác nhận thay danh sách nháp hiện có');
  if(request.headers.get('x-demo-data')!=='1')throw new ApiError(400,'DEMO_DATA_REQUIRED','Chỉ dùng ảnh tổng hợp hoặc đã loại bỏ thông tin cá nhân trong bản thử nghiệm');
  const type=request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();if(!type||!['image/jpeg','image/png','image/webp'].includes(type))throw new ApiError(415,'UNSUPPORTED_IMAGE','Chỉ hỗ trợ JPEG, PNG, WebP');
  limit(`ocr:${userId}`,6,600000);
  if(shared.spOcrBusy)throw new ApiError(429,'OCR_BUSY','OCR đang xử lý, thử lại sau');shared.spOcrBusy=true;
  const key=randomUUID()+'.jpg';let saved=false,attemptedCommit=false;const started=Date.now();
  try{
    const input=await boundedBody(request,8*1024*1024); if(!input.length)throw new ApiError(400,'EMPTY_IMAGE','Ảnh trống');
    await mkdir(imageDir(),{recursive:true});
    const result=await recognize(input,key);saved=true;
    const extraction=await extract(result.text,id);
    attemptedCommit=true;
    await db().$transaction(async tx=>{
      await claimRevision(tx,userId,id,revision,{revision:{increment:1},imageKey:key,confirmedAt:null,confirmedRevision:null},true);
      await tx.prescriptionItem.deleteMany({where:{prescriptionId:id}});
      if(extraction.items.length)await tx.prescriptionItem.createMany({data:extraction.items});
      await tx.ocrResult.create({data:{prescriptionId:id,engine:'Tesseract.js',engineVersion:result.engineVersion,language:'vie+eng',status:'COMPLETED',rawText:result.text,confidence:result.confidence,processingMs:Date.now()-started,completedAt:new Date(),preprocessing:{algorithm:'ADAPTIVE_V532',orientation:'EXIF',resizeMax:2400,grayscale:true,normalize:'adaptive',deskewAngle:result.adaptive.angle,projectionAngle:result.adaptive.projectionAngle,projectionGain:result.adaptive.projectionGain,selectedMethod:result.adaptive.selected,attempts:result.adaptive.attempts,targetSize:result.adaptive.targetSize},imageQuality:{width:result.width,height:result.height},extractedFields:{catalogVersion:extraction.version,prescriptionRevision:revision+1,requiresReview:true,suggestions:extraction.suggestions}}});
    });
    if(current.imageKey&&current.imageKey!==key) {try{await unlink(imagePath(current.imageKey));}catch{/* prior file may not exist */}}
    return getPrescription(userId,id);
  }catch(e){
    // Do not delete a possibly committed image if the database response was ambiguous.
    if(!attemptedCommit || (e instanceof ApiError&&e.code==='REVISION_CONFLICT')) {try{await unlink(imagePath(key));}catch{}}
    if(saved&&attemptedCommit)console.warn('[ocr] review transaction outcome if request failed');
    throw e;
  }finally{shared.spOcrBusy=false;}
}
export async function getPrescriptionImage(userId:string,id:string){
  const current=await getOwnedRevision(userId,id);if(!current.imageKey)throw new ApiError(404,'IMAGE_NOT_FOUND','Không tìm thấy ảnh');
  let bytes:Buffer;try{bytes=await readFile(imagePath(current.imageKey));}catch{throw new ApiError(404,'IMAGE_NOT_FOUND','Ảnh không còn trên máy chủ thử nghiệm');}
  return new Response(new Uint8Array(bytes),{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
