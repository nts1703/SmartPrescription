import { z } from 'zod';
import { Prisma } from '@/generated/prisma/client';
import { db } from './db';
import { ApiError } from './http';
import { catalogVersion } from './catalog';
import { idSchema, revisionSchema } from './prescriptions';
import { screen, type Entry } from './analysis-engine-v3.mjs';
export const analyzeSchema=z.object({revision:revisionSchema,contextIds:z.array(idSchema).max(5).default([]),acknowledgeDemo:z.literal(true)}).strict();
const versionSelect={id:true,version:true,status:true} as const;
export async function analyze(userId:string,id:string,input:z.infer<typeof analyzeSchema>){
  const start=Date.now();
  const version=await catalogVersion();
  if(!version.demo) throw new ApiError(503,'ANALYSIS_DEMO_ONLY','Chức năng sàng lọc ứng viên chỉ dành cho thử nghiệm');
  const contextIds=[...new Set(input.contextIds)];
  if(contextIds.includes(id))throw new ApiError(400,'INVALID_CONTEXT','Không chọn lại đơn hiện tại');
  return db().$transaction(async tx=>{
    const current=await tx.prescription.findFirst({where:{id,profile:{userId}},select:{id:true,profileId:true,revision:true,status:true,confirmedRevision:true}});
    if(!current)throw new ApiError(404,'PRESCRIPTION_NOT_FOUND','Không tìm thấy đơn thuốc');
    if(current.revision!==input.revision||current.confirmedRevision!==current.revision||current.status==='DRAFT')throw new ApiError(409,'CONFIRMATION_REQUIRED','Cần xác nhận phiên bản hiện tại');
    const all=await tx.prescription.findMany({where:{id:{in:[id,...contextIds]},profileId:current.profileId,profile:{userId}},select:{id:true,revision:true,confirmedRevision:true,status:true,items:{select:{id:true,drugId:true,drugName:true,isConfirmed:true}}}});
    if(all.length!==contextIds.length+1)throw new ApiError(404,'CONTEXT_NOT_FOUND','Không tìm thấy đơn thuốc cùng hồ sơ');
    if(all.some(p=>p.status==='DRAFT'||p.confirmedRevision!==p.revision||!p.items.length||p.items.some(i=>!i.isConfirmed)))throw new ApiError(409,'CONFIRMATION_REQUIRED','Tất cả đơn thuốc phải được xác nhận');
    const items=all.flatMap(p=>p.items);
    if(items.length>100)throw new ApiError(400,'TOO_MANY_ITEMS','Tối đa 100 dòng thuốc mỗi lần phân tích');
    const drugIds=[...new Set(items.flatMap(i=>i.drugId?[i.drugId]:[]))];
    const drugs=await tx.drug.findMany({where:{id:{in:drugIds},dataVersionId:version.id,isActive:true},select:{id:true,ingredients:{select:{ingredient:{select:{id:true,code:true,name:true,ddinterId:true}},mappingStatus:true}}}});
    const lookup=new Map(drugs.map(d=>[d.id,d]));
    const codes=[...new Set(drugs.flatMap(d=>d.ingredients.map(l=>l.ingredient.code)))];
    // Import V1 stores cross-source candidates with exact source locators. Never fuzzy-join names.
    const aliases=await tx.activeIngredientAlias.findMany({where:{aliasType:{in:['DAV_EXACT_NAME','DAV_ALIAS_CANDIDATE','DAV_CURATED_ALIAS_CANDIDATE']},active_ingredients:{dataVersionId:version.id,ddinterId:{not:null}},OR:codes.map(code=>({sourceLocator:{startsWith:`DAV candidate:${code}; DDInter:`}}))},select:{sourceLocator:true,active_ingredients:{select:{id:true,ddinterId:true}}}});
    const cross=new Map<string,Set<string>>();
    for(const a of aliases){const m=/^DAV candidate:([^;]+); DDInter:(.+)$/.exec(a.sourceLocator??'');if(!m||m[2]!==a.active_ingredients.ddinterId)continue;const set=cross.get(m[1])??new Set<string>();set.add(a.active_ingredients.id);cross.set(m[1],set);}
    const entries:Entry[]=[];
    for(const i of items){const d=i.drugId?lookup.get(i.drugId):undefined;if(!d?.ingredients.length){entries.push({itemId:i.id,ingredientId:null,targetId:null,name:i.drugName});continue;}
      for(const l of d.ingredients){const a=l.ingredient;const candidates=cross.get(a.code);entries.push({itemId:i.id,ingredientId:a.id,targetId:a.ddinterId?a.id:candidates?.size===1?[...candidates][0]:null,name:a.name});}}
    if(entries.length>160)throw new ApiError(400,'TOO_MANY_INGREDIENTS','Tối đa 160 thành phần ứng viên');
    const targets=[...new Set(entries.flatMap(e=>e.targetId?[e.targetId]:[]))];
    const hits=await tx.drugInteraction.findMany({where:{dataVersionId:version.id,ingredientAId:{in:targets},ingredientBId:{in:targets}},select:{id:true,ingredientAId:true,ingredientBId:true,level:true,evidence:true,sourceLocator:true,source:{select:{name:true,citation:true,url:true}}}});
    const map=new Map(hits.map(h=>[JSON.stringify([h.ingredientAId,h.ingredientBId].sort()),h]));
    const result=screen(entries,map);
    const snapshot={demo:true,clinicalVerified:false,contexts:all.map(p=>({id:p.id,revision:p.revision})),entries};
    const resultSnapshot={demo:true,clinicalVerified:false,highestCandidateLevel:result.highestLevel,candidatePairs:result.candidatePairs,unresolvedCandidatePairs:result.unknownPairs,verifiedPairs:0,dosageEvaluated:false,notice:'Sàng lọc ứng viên chưa xác minh. Không thay đổi điều trị dựa trên kết quả này.'};
    const claim=await tx.prescription.updateMany({where:{id,profile:{userId},revision:input.revision,confirmedRevision:input.revision,status:{in:['CONFIRMED','ANALYZED']}},data:{status:'ANALYZED'}});
    if(claim.count!==1)throw new ApiError(409,'REVISION_CONFLICT','Đơn thuốc đã thay đổi');
    await tx.prescriptionContext.deleteMany({where:{prescriptionId:id}});
    if(contextIds.length)await tx.prescriptionContext.createMany({data:contextIds.map(existingPrescriptionId=>({prescriptionId:id,existingPrescriptionId}))});
    const saved=await tx.analysisResult.create({data:{prescriptionId:id,dataVersionId:version.id,prescriptionRevision:input.revision,highestLevel:'UNKNOWN',totalIngredients:result.totalIngredients,totalPairs:result.totalPairs,evaluatedPairs:0,unknownPairs:result.totalPairs,inputSnapshot:snapshot as unknown as Prisma.InputJsonValue,resultSnapshot,engineVersion:'candidate-v3',processingMs:Date.now()-start,summary:resultSnapshot.notice,alerts:{create:result.alerts.map(a=>({type:a.type,level:a.level,title:a.title,interactionId:a.interactionId,affectedItems:a.affectedItems??[],evidenceSnapshot:a.evidenceSnapshot as Prisma.InputJsonValue,description:'Kết quả ứng viên chưa xác minh; cần đối chiếu với chuyên gia y tế.'}))}},include:{alerts:true,dataVersion:{select:versionSelect}}});
    return {...saved,stale:false};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:30000,maxWait:5000}).catch(e=>{if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2034')throw new ApiError(409,'REVISION_CONFLICT','Dữ liệu thay đổi đồng thời; hãy thử lại');throw e;});
}
export async function latestAnalysis(userId:string,id:string){
  const p=await db().prescription.findFirst({where:{id,profile:{userId}},select:{id:true,revision:true,status:true,confirmedRevision:true}});
  if(!p)throw new ApiError(404,'PRESCRIPTION_NOT_FOUND','Không tìm thấy đơn thuốc');
  const a=await db().analysisResult.findFirst({where:{prescriptionId:id},orderBy:[{createdAt:'desc'},{id:'desc'}],include:{alerts:true,dataVersion:{select:versionSelect}}});
  if(!a)return null;
  const snap=a.inputSnapshot as {contexts?:{id:string;revision:number}[]};
  const contexts=snap.contexts??[];
  const rows=await db().prescription.findMany({where:{id:{in:contexts.map(c=>c.id)},profile:{userId}},select:{id:true,revision:true,confirmedRevision:true,status:true}});
  const stale=p.revision!==a.prescriptionRevision||p.status==='DRAFT'||!contexts.length||contexts.some(c=>!rows.some(r=>r.id===c.id&&r.revision===c.revision&&r.confirmedRevision===r.revision&&r.status!=='DRAFT'));
  return {...a,stale};
}
