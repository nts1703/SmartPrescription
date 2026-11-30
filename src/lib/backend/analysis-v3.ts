import { buildMappingIndex, selectMapping } from './ingredient-mapping.mjs';
import { z } from 'zod';
import { Prisma } from '@/generated/prisma/client';
import { db } from './db';
import { ApiError } from './http';
import { catalogVersion } from './catalog';
import { idSchema, revisionSchema } from './prescriptions';
import { screen, type Entry } from './analysis-engine-v3.mjs';
import { validReview } from './verified-risk-policy';
import {
  assessDosage,
  type DoseRule
} from './dosage-assessment';
import {
  evaluateVerifiedAnalysis,
  type VerifiedEntry
} from './verified-analysis';

import {
  type PrescriptionOwner,
  isGuestOwner,
  prescriptionOwnerWhere,
  ownedPrescriptionWhere
} from './prescription-access';

import {
  requireOperationConsent
} from './operation-consent';
export const analyzeSchema=z.object({revision:revisionSchema,contextIds:z.array(idSchema).max(5).default([]),
  contextItemIds:z.array(idSchema).max(100).default([]),acknowledgeDemo:z.literal(true)}).strict();
const versionSelect={id:true,version:true,status:true} as const;
export async function analyze(userId:PrescriptionOwner,id:string,input:z.infer<typeof analyzeSchema>){
  const start=Date.now();

  await requireOperationConsent(userId);

  const guest=isGuestOwner(userId);

  if(
    guest &&
    (
      input.contextIds.length ||
      input.contextItemIds.length
    )
  ){
    throw new ApiError(
      400,
      'GUEST_CONTEXT_FORBIDDEN',
      'Guest cannot use historical medications'
    );
  }
  const version=await catalogVersion();
  if(!version.demo) throw new ApiError(503,'ANALYSIS_DEMO_ONLY','Chức năng sàng lọc ứng viên chỉ dành cho thử nghiệm');
  if(input.contextIds.length){
    throw new ApiError(
      400,
      'EXPLICIT_MEDICATION_SELECTION_REQUIRED',
      'Select individual active medication items'
    );
  }

  const selectedIds=[
    ...new Set(input.contextItemIds)
  ];

  return db().$transaction(async tx=>{
    const current=await tx.prescription.findFirst({where:ownedPrescriptionWhere(userId,id),select:{id:true,profileId:true,revision:true,status:true,confirmedRevision:true}});
    if(!current)throw new ApiError(404,'PRESCRIPTION_NOT_FOUND','Không tìm thấy đơn thuốc');
    if(current.revision!==input.revision||current.confirmedRevision!==current.revision||current.status==='DRAFT')throw new ApiError(409,'CONFIRMATION_REQUIRED','Cần xác nhận phiên bản hiện tại');
    const selected=selectedIds.length
      ? await tx.prescriptionItem.findMany({
        where:{
          id:{in:selectedIds},
          prescription:{
            id:{not:id},
            profileId:current.profileId,
            ...prescriptionOwnerWhere(userId)
          }
        },
        select:{
          id:true,
          prescriptionId:true,
          usageStatus:true,
          isConfirmed:true
        }
      })
      : [];

    if(selected.length!==selectedIds.length){
      throw new ApiError(
        404,
        'CONTEXT_ITEM_NOT_FOUND',
        'Selected medication was not found'
      );
    }

    if(selected.some(
      item=>item.usageStatus!=='ACTIVE'||
        !item.isConfirmed
    )){
      throw new ApiError(
        409,
        'ACTIVE_MEDICATION_REQUIRED',
        'Only confirmed active medication is allowed'
      );
    }

    const contextIds=[
      ...new Set(
        selected.map(item=>item.prescriptionId)
      )
    ];

    if(contextIds.length>5){
      throw new ApiError(
        400,
        'TOO_MANY_CONTEXTS',
        'Maximum five historical prescriptions'
      );
    }

    const all=await tx.prescription.findMany({where:{id:{in:[id,...contextIds]},profileId:current.profileId,...prescriptionOwnerWhere(userId)},select:{id:true,revision:true,confirmedRevision:true,status:true,items:{select:{id:true,drugId:true,
        drugName:true,
        isConfirmed:true,
        strengthText:true,
        dosageForm:true,
        route:true,
        dosePerIntake:true,
        doseUnit:true,
        frequencyPerDay:true,
        usageText:true}}}});
    if(all.length!==contextIds.length+1)throw new ApiError(404,'CONTEXT_NOT_FOUND','Không tìm thấy đơn thuốc cùng hồ sơ');
    if(all.some(p=>p.status==='DRAFT'||p.confirmedRevision!==p.revision||!p.items.length||p.items.some(i=>!i.isConfirmed)))throw new ApiError(409,'CONFIRMATION_REQUIRED','Tất cả đơn thuốc phải được xác nhận');
    const chosen=new Set(selectedIds);

    const items=all.flatMap(p=>
      p.id===id
        ? p.items
        : p.items.filter(i=>chosen.has(i.id))
    );
    if(items.length>100)throw new ApiError(400,'TOO_MANY_ITEMS','Tối đa 100 dòng thuốc mỗi lần phân tích');
    const drugIds=[...new Set(items.flatMap(i=>i.drugId?[i.drugId]:[]))];
    const drugs=await tx.drug.findMany({where:{id:{in:drugIds},dataVersionId:version.id,isActive:true},select:{id:true,ingredients:{select:{ingredient:{select:{id:true,code:true,name:true,ddinterId:true}},
      strengthValue:true,
      strengthUnit:true,
      denominatorValue:true,
      denominatorUnit:true,
      strengthText:true,
      mappingStatus:true,
      reviewedById:true,
      reviewedAt:true}}}});
    const lookup=new Map(drugs.map(d=>[d.id,d]));
    const ingredientIds=[...new Set(
      drugs.flatMap(d=>d.ingredients.map(l=>l.ingredient.id))
    )];

    const mappings=await tx.ingredientMapping.findMany({
      where:{
        dataVersionId:version.id,
        sourceIngredientId:{in:ingredientIds},
        reviewStatus:{
          in:['UNREVIEWED','NEEDS_REVIEW','VERIFIED']
        },
        targetIngredient:{
          dataVersionId:version.id,
          ddinterId:{not:null}
        }
      },
      select:{
        sourceIngredientId:true,
        targetIngredientId:true,
        reviewStatus:true,
        reviewedById:true,
        reviewedAt:true,
        sourceLocator:true
      }
    });

    const cross=buildMappingIndex(mappings);
    const entries:Entry[]=[];

    const verifiedEntries:VerifiedEntry[]=[];

    const reviewTime=new Date();

    for(const i of items){

      const d=i.drugId
        ? lookup.get(i.drugId)
        : undefined;

      if(!d?.ingredients.length){

        const entry={
          itemId:i.id,
          ingredientId:null,
          targetId:null,
          name:i.drugName
        };

        entries.push(entry);

        verifiedEntries.push({

          ...entry,

          identityVerified:false,

          mappingVerified:false
        });

        continue;
      }

      for(const l of d.ingredients){

        const a=l.ingredient;

        const target=selectMapping(
          cross,a.id
        );

        const entry={

          itemId:i.id,

          ingredientId:a.id,

          targetId:a.ddinterId
            ? a.id
            : target,

          name:a.name
        };

        entries.push(entry);

        const identityVerified=

          l.mappingStatus==='VERIFIED' &&

          validReview(l,reviewTime);

        const mappingVerified=

          Boolean(a.ddinterId) ||

          mappings.some(m=>

            m.sourceIngredientId===a.id &&

            m.targetIngredientId===
              entry.targetId &&

            m.reviewStatus==='VERIFIED' &&

            validReview(m,reviewTime) &&

            Boolean(
              m.sourceLocator?.trim()
            )
          );

        verifiedEntries.push({

          ...entry,

          identityVerified,

          mappingVerified
        });
      }
    }

    if(entries.length>160)throw new ApiError(400,'TOO_MANY_INGREDIENTS','Tối đa 160 thành phần ứng viên');
    const targets=[...new Set(entries.flatMap(e=>e.targetId?[e.targetId]:[]))];
    const hits=await tx.drugInteraction.findMany({where:{dataVersionId:version.id,ingredientAId:{in:targets},ingredientBId:{in:targets}},select:{id:true,ingredientAId:true,ingredientBId:true,level:true,evidence:true,sourceLocator:true,sourceSeverity:true,reviewStatus:true,
      reviewedAt:true,
      reviewedById:true,
      dataVersionId:true,
      mechanism:true,
      clinicalEffect:true,
      recommendation:true,
      source:{select:{name:true,citation:true,url:true}}}});
    const map=new Map(hits.map(h=>[JSON.stringify([h.ingredientAId,h.ingredientBId].sort()),h]));
    const result=screen(entries,map);

    const verifiedResult=
      evaluateVerifiedAnalysis(

        verifiedEntries,

        map,

        {
          id:version.id,
          status:version.status
        }
      );

    // FR-11: dosage assessment.
    // Never infer a strength basis from the
    // absence of denominator information.

    const doseRules=await tx.dosageRule.findMany({

      where:{

        dataVersionId:version.id,

        ingredientId:{
          in:ingredientIds
        },

        reviewStatus:'VERIFIED'
      },

      select:{

        id:true,

        ingredientId:true,

        dataVersionId:true,

        reviewStatus:true,

        reviewedById:true,

        reviewedAt:true,

        sourceLocator:true,

        route:true,

        dosageForm:true,

        doseUnit:true,

        maxDailyDose:true,

        maxSingleDose:true,

        population:true,

        indication:true,

        minAgeYears:true,

        maxAgeYears:true,

        conditions:true,

        limitations:true
      }
    });

    const normalizedRules:DoseRule[]=
      doseRules.map(rule=>({

        ...rule,

        maxDailyDose:
          rule.maxDailyDose?.toString()??null,

        maxSingleDose:
          rule.maxSingleDose?.toString()??null
      }));

    const dosageAssessment=ingredientIds.map(
      ingredientId=>{

        const rows=items.flatMap(item=>{

          const drug=item.drugId
            ? lookup.get(item.drugId)
            : undefined;

          return (
            drug?.ingredients??[]
          ).filter(link=>

            link.ingredient.id===ingredientId

          ).map(link=>({

            item,

            link
          }));
        });

        const routes=new Set(
          rows.map(row=>

            row.item.route
              ?.trim()
              .toLowerCase()??null
          )
        );

        const forms=new Set(
          rows.map(row=>

            row.item.dosageForm
              ?.trim()
              .toLowerCase()??null
          )
        );

        const route=routes.size===1
          ? [...routes][0]
          : null;

        const dosageForm=forms.size===1
          ? [...forms][0]
          : null;

        const doses=rows.map(
          ({item,link})=>({

            // No approved structured strength
            // basis or schedule confirmation yet.
            // Keep clinical calculation disabled.

            verified:false,

            basis:'CONCENTRATION' as const,

            strengthValue:
              link.strengthValue?.toString()??'',

            strengthUnit:
              link.strengthUnit??'',

            denominatorValue:
              link.denominatorValue?.toString()??undefined,

            denominatorUnit:
              link.denominatorUnit??undefined,

            dosePerIntake:
              item.dosePerIntake?.toString()??'',

            doseUnit:
              item.doseUnit??'',

            frequencyPerDay:
              item.frequencyPerDay?.toString()??'',

            scheduleIndeterminate:true
          })
        );

        return {

          ingredientId,

          affectedItems:[
            ...new Set(
              rows.map(row=>row.item.id)
            )
          ],

          ...assessDosage(

            doses,

            normalizedRules.filter(
              rule=>rule.ingredientId===ingredientId
            ),

            {

              ingredientId,

              dataVersionId:version.id,

              publicationStatus:
                version.status,

              route,

              dosageForm,

              ageYears:null
            }
          )
        };
      }
    );

    const dosageSnapshot={

      status:'UNKNOWN',

      evaluated:false,

      evaluatedIngredientCount:0,

      totalKnownIngredients:
        ingredientIds.length,

      unresolvedItemIds:
        verifiedResult.unresolvedItemIds,

      ruleCount:
        normalizedRules.length,

      assessments:
        dosageAssessment,

      notice:
        'Verified dosage basis, schedule and applicable rules are required.'
    };


    const snapshot={demo:true,clinicalVerified:false,contexts:all.map(p=>({
      id:p.id,
      revision:p.revision
    })),
    selectedContextItemIds:selectedIds,
    entries,
    verifiedEntries};
    const resultSnapshot={demo:true,clinicalVerified:false,highestCandidateLevel:result.highestCandidateLevel,candidatePairs:result.candidatePairs,unresolvedCandidatePairs:result.unknownPairs,unmappedItems:result.unmappedItems,highestVerifiedLevel:result.highestVerifiedLevel,verifiedPairs:verifiedResult.verifiedPairs,
      verifiedAssessment:verifiedResult,
      dosageEvaluated:false,
      dosageAssessment:dosageSnapshot,
      notice:'Sàng lọc ứng viên chưa xác minh. Không thay đổi điều trị dựa trên kết quả này.'};
    const claim=await tx.prescription.updateMany({where:{...ownedPrescriptionWhere(userId,id),revision:input.revision,confirmedRevision:input.revision,status:{in:['CONFIRMED','ANALYZED']}},data:{status:'ANALYZED'}});
    if(claim.count!==1)throw new ApiError(409,'REVISION_CONFLICT','Đơn thuốc đã thay đổi');
    await tx.prescriptionContext.deleteMany({where:{prescriptionId:id}});
    for(const existingPrescriptionId of contextIds){

      const context=await tx.prescriptionContext.create({
        data:{
          prescriptionId:id,
          existingPrescriptionId
        },
        select:{id:true}
      });

      const selectedItems=selected.filter(
        i=>i.prescriptionId===existingPrescriptionId
      );

      await tx.prescriptionContextItem.createMany({
        data:selectedItems.map(i=>({
          contextId:context.id,
          prescriptionItemId:i.id
        }))
      });
    }
    const saved=await tx.analysisResult.create({data:{prescriptionId:id,dataVersionId:version.id,prescriptionRevision:input.revision,highestLevel:'UNKNOWN',totalIngredients:result.totalIngredients,totalPairs:result.totalPairs,evaluatedPairs:0,unknownPairs:result.totalPairs,inputSnapshot:snapshot as unknown as Prisma.InputJsonValue,resultSnapshot,engineVersion:'candidate-v3.2',processingMs:Date.now()-start,summary:resultSnapshot.notice,alerts:{create:result.alerts.map(a=>({type:a.type,level:'UNKNOWN',title:a.title,interactionId:a.interactionId,affectedItems:a.affectedItems??[],evidenceSnapshot:a.evidenceSnapshot as Prisma.InputJsonValue,description:'Kết quả ứng viên chưa xác minh; cần đối chiếu với chuyên gia y tế.'}))}},include:{alerts:true,dataVersion:{select:versionSelect}}});
    return {...saved,stale:false};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:30000,maxWait:5000}).catch(e=>{if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2034')throw new ApiError(409,'REVISION_CONFLICT','Dữ liệu thay đổi đồng thời; hãy thử lại');throw e;});
}
export async function latestAnalysis(userId:PrescriptionOwner,id:string){
  const p=await db().prescription.findFirst({where:ownedPrescriptionWhere(userId,id),select:{id:true,revision:true,status:true,confirmedRevision:true}});
  if(!p)throw new ApiError(404,'PRESCRIPTION_NOT_FOUND','Không tìm thấy đơn thuốc');
  const a=await db().analysisResult.findFirst({where:{prescriptionId:id},orderBy:[{createdAt:'desc'},{id:'desc'}],include:{alerts:true,dataVersion:{select:versionSelect}}});
  if(!a)return null;
  const snap=a.inputSnapshot as {contexts?:{id:string;revision:number}[]};
  const contexts=snap.contexts??[];
  const rows=await db().prescription.findMany({where:{id:{in:contexts.map(c=>c.id)},...prescriptionOwnerWhere(userId)},select:{id:true,revision:true,confirmedRevision:true,status:true}});
  const stale=a.engineVersion!=='candidate-v3.2'||p.revision!==a.prescriptionRevision||p.status==='DRAFT'||!contexts.length||contexts.some(c=>!rows.some(r=>r.id===c.id&&r.revision===c.revision&&r.confirmedRevision===r.revision&&r.status!=='DRAFT'));
  if(a.engineVersion!=='candidate-v3.2'){
    return {
      ...a,
      stale:true,
      highestLevel:'UNKNOWN',
      evaluatedPairs:0,
      unknownPairs:a.totalPairs,
      alerts:a.alerts.map(alert=>({
        ...alert,
        level:'UNKNOWN',
        evidenceSnapshot:{
          obsolete:true,
          clinicalVerified:false
        }
      })),
      resultSnapshot:{
        demo:true,
        obsolete:true,
        clinicalVerified:false,
        highestCandidateLevel:'UNKNOWN',
        highestVerifiedLevel:'UNKNOWN',
        verifiedPairs:0,
        notice:'Obsolete screening result. Re-analysis required.'
      }
    };
  }
  return {...a,stale};
}
