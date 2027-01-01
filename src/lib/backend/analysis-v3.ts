import { buildMappingIndex, selectMapping } from './ingredient-mapping.mjs';
import { z } from 'zod';
import { Prisma, type AlertLevel, type AlertType } from '@/generated/prisma/client';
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

function exposeAlertMetadata<T extends {evidenceSnapshot?:unknown}>(alerts:T[]){
  return alerts.map(alert=>{
    const snapshot=alert.evidenceSnapshot&&typeof alert.evidenceSnapshot==='object'
      ? alert.evidenceSnapshot as Record<string,unknown>
      : {};
    return {
      ...alert,
      comparisonType:snapshot.comparisonType??null,
      sources:Array.isArray(snapshot.sources)?snapshot.sources:[]
    };
  });
}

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

    const historical=current.profileId
      ? await tx.prescription.findMany({
        where:{
          id:{not:id},
          profileId:current.profileId,
          ...prescriptionOwnerWhere(userId),
          status:{in:['CONFIRMED','ANALYZED']}
        },
        select:{
          id:true,
          revision:true,
          confirmedRevision:true,
          status:true,
          prescriptionDate:true,
          items:{select:{id:true,usageStatus:true,isConfirmed:true}}
        }
      })
      : [];

    const activeHistory=historical.filter(p=>
      p.status!=='DRAFT'&&
      p.revision===p.confirmedRevision&&
      p.items.some(item=>item.usageStatus==='ACTIVE'&&item.isConfirmed)
    );

    const contextIds=activeHistory.map(p=>p.id);

    const all=await tx.prescription.findMany({where:{id:{in:[id,...contextIds]},profileId:current.profileId,...prescriptionOwnerWhere(userId)},select:{id:true,revision:true,confirmedRevision:true,status:true,prescriptionDate:true,items:{select:{id:true,drugId:true,
        drugName:true,
        isConfirmed:true,
        usageStatus:true,
        strengthText:true,
        dosageForm:true,
        route:true,
        dosePerIntake:true,
        doseUnit:true,
        frequencyPerDay:true,
        usageText:true}}}});
    if(all.length!==contextIds.length+1)throw new ApiError(404,'CONTEXT_NOT_FOUND','Không tìm thấy đơn thuốc cùng hồ sơ');
    if(all.some(p=>p.status==='DRAFT'||p.confirmedRevision!==p.revision))throw new ApiError(409,'CONFIRMATION_REQUIRED','Tất cả đơn thuốc phải được xác nhận');
    const currentPrescription=all.find(p=>p.id===id)!;
    if(!currentPrescription.items.length||currentPrescription.items.some(item=>!item.isConfirmed))throw new ApiError(409,'CONFIRMATION_REQUIRED','Tất cả thuốc trong đơn mới phải được xác nhận');
    const items=[
      ...currentPrescription.items.map(item=>({
        ...item,
        prescriptionId:id,
        source:'NEW' as const,
        prescribedAt:currentPrescription.prescriptionDate
      })),
      ...all.filter(p=>p.id!==id).flatMap(p=>
        p.items
          .filter(item=>item.usageStatus==='ACTIVE'&&item.isConfirmed)
          .map(item=>({
            ...item,
            prescriptionId:p.id,
            source:'EXISTING' as const,
            prescribedAt:p.prescriptionDate
          }))
      )
    ];
    if(items.length>500)throw new ApiError(400,'TOO_MANY_ITEMS','Quá nhiều dòng thuốc để phân tích đầy đủ; không có thuốc nào bị bỏ qua.');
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
          name:i.drugName,
          medicationName:i.drugName,
          source:i.source,
          prescriptionId:i.prescriptionId,
          prescribedAt:i.prescribedAt?.toISOString()??null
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

          name:a.name,
          medicationName:i.drugName,
          source:i.source,
          prescriptionId:i.prescriptionId,
          prescribedAt:i.prescribedAt?.toISOString()??null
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


    const published=version.status==='PUBLISHED'&&!version.demo;
    const assessmentSource=published?'VERIFIED':'CANDIDATE';
    const scopeMedication=(item:typeof items[number])=>({
      itemId:item.id,
      name:item.drugName,
      ingredients:[...new Set(entries.filter(entry=>entry.itemId===item.id).map(entry=>entry.name))],
      ...(item.source==='EXISTING'?{
        prescriptionId:item.prescriptionId,
        prescribedAt:item.prescribedAt?.toISOString()??null
      }: {})
    });
    const scopeSummary={
      newMedicationCount:items.filter(item=>item.source==='NEW').length,
      existingMedicationCount:items.filter(item=>item.source==='EXISTING').length,
      newMedications:items.filter(item=>item.source==='NEW').map(scopeMedication),
      existingMedications:items.filter(item=>item.source==='EXISTING').map(scopeMedication)
    };

    const interactionById=new Map(hits.map(hit=>[hit.id,hit]));
    type StoredAlert={
      type:AlertType;
      level:AlertLevel;
      title:string;
      interactionId?:string|null;
      affectedItems?:string[];
      description?:string|null;
      recommendation?:string|null;
      evidenceSnapshot:Record<string,unknown>;
    };
    const verifiedAlerts:StoredAlert[] = [];

    for(const pair of verifiedResult.pairs){
      if(pair.level!=='RED'&&pair.level!=='YELLOW')continue;
      const hit=pair.interactionId
        ? interactionById.get(pair.interactionId)
        : undefined;
      verifiedAlerts.push({
        type:'INTERACTION',
        level:pair.level,
        title:`Tương tác đã xác minh: ${pair.ingredientAName} - ${pair.ingredientBName}`,
        interactionId:pair.interactionId,
        affectedItems:pair.affectedItems,
        description:hit?.clinicalEffect??null,
        recommendation:hit?.recommendation??null,
        evidenceSnapshot:{
          clinicalVerified:true,
          verifiedLevel:pair.level,
          sourceSeverity:hit?.sourceSeverity??null,
          sourceLocator:hit?.sourceLocator??null,
          source:hit?.source??null,
          comparisonType:pair.comparisonType,
          sources:pair.sources
        }
      });
    }

    const unknownByType=new Map<string,typeof verifiedResult.pairs>();
    for(const pair of verifiedResult.pairs){
      if(pair.level!=='UNKNOWN')continue;
      const group=unknownByType.get(pair.comparisonType)??[];
      group.push(pair);
      unknownByType.set(pair.comparisonType,group);
    }
    for(const [comparisonType,pairs] of unknownByType){
      const sources=[...new Map(pairs.flatMap(pair=>pair.sources).map(source=>[
        `${source.source}:${source.itemId}`,source
      ])).values()];
      verifiedAlerts.push({
        type:'INSUFFICIENT_DATA',
        level:'UNKNOWN',
        title:`${pairs.length} cặp ${comparisonType} chưa đủ dữ liệu xác minh`,
        affectedItems:[...new Set(pairs.flatMap(pair=>pair.affectedItems))],
        evidenceSnapshot:{
          clinicalVerified:false,
          comparisonType,
          sources,
          unknownPairCount:pairs.length
        }
      });
    }
    for(const duplicate of verifiedResult.duplicates){
      verifiedAlerts.push({
        type:'DUPLICATE_INGREDIENT',
        level:duplicate.level,
        title:`${duplicate.level==='YELLOW'?'Trùng':'Nghi trùng'} hoạt chất: ${duplicate.ingredientNameA} / ${duplicate.ingredientNameB}`,
        affectedItems:duplicate.affectedItems,
        evidenceSnapshot:{
          clinicalVerified:duplicate.level==='YELLOW',
          comparisonType:duplicate.comparisonType,
          sources:duplicate.sources
        }
      });
    }
    if(!verifiedResult.pairs.length&&verifiedResult.unresolvedItemIds.length){
      const sources=entries.filter(entry=>verifiedResult.unresolvedItemIds.includes(entry.itemId)).map(entry=>({
        source:entry.source??'NEW',
        itemId:entry.itemId,
        medicationName:entry.medicationName??entry.name,
        prescriptionId:entry.prescriptionId??null,
        prescribedAt:entry.prescribedAt??null
      }));
      verifiedAlerts.push({
        type:'INSUFFICIENT_DATA',
        level:'UNKNOWN',
        title:'Chưa đủ dữ liệu thành phần để phân tích',
        affectedItems:verifiedResult.unresolvedItemIds,
        evidenceSnapshot:{clinicalVerified:false,comparisonType:null,sources}
      });
    }

    const verifiedInteractionIds=new Set(verifiedAlerts
      .filter(alert=>alert.type==='INTERACTION'&&alert.interactionId)
      .map(alert=>alert.interactionId));
    const candidateOnlyAlerts=published
      ? result.alerts.filter(alert=>alert.type==='INTERACTION'&&alert.interactionId&&!verifiedInteractionIds.has(alert.interactionId))
        .map(alert=>({...alert,level:'UNKNOWN' as const,description:'Candidate signal is not clinically verified.'}))
      : [];
    const alertsToStore:StoredAlert[]=published
      ? [...verifiedAlerts,...candidateOnlyAlerts]
      : result.alerts.map(alert=>({...alert,level:'UNKNOWN' as const,description:'Kết quả ứng viên chưa xác minh; cần đối chiếu với chuyên gia y tế.'}));

    const checkedPairs=published?verifiedResult.pairs:result.checkedPairs;
    const clinicalVerified=published&&verifiedResult.clinicalVerified;
    const notice=version.demo
      ? 'Sàng lọc ứng viên chưa xác minh. Không thay đổi điều trị dựa trên kết quả này.'
      : clinicalVerified
        ? 'Toàn bộ cặp thuốc trong phạm vi đã được đánh giá theo phiên bản dữ liệu đã xuất bản.'
        : `Đánh giá xác minh chưa đầy đủ: ${verifiedResult.unknownPairs} cặp UNKNOWN; không suy ra an toàn từ các cặp thiếu dữ liệu.`;
    const snapshot={demo:version.demo,clinicalVerified,assessmentSource,contexts:all.map(p=>({
      id:p.id,
      revision:p.revision,
      activeItemIds:p.id===id
        ? p.items.map(item=>item.id)
        : p.items.filter(item=>item.usageStatus==='ACTIVE'&&item.isConfirmed).map(item=>item.id)
    })),
    selectedContextItemIds:selectedIds,
    entries,
    verifiedEntries};
    const resultSnapshot={demo:version.demo,clinicalVerified,assessmentSource,scopeSummary,checkedPairs,highestCandidateLevel:result.highestCandidateLevel,candidatePairs:result.candidatePairs,unresolvedCandidatePairs:result.unknownPairs,unmappedItems:result.unmappedItems,highestVerifiedLevel:verifiedResult.highestLevel,verifiedPairs:verifiedResult.verifiedPairs,unknownPairs:verifiedResult.unknownPairs,
      verifiedAssessment:verifiedResult,
      dosageEvaluated:false,
      dosageAssessment:dosageSnapshot,
      notice};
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

      const selectedItems=all
        .find(p=>p.id===existingPrescriptionId)!
        .items
        .filter(item=>item.usageStatus==='ACTIVE'&&item.isConfirmed);

      await tx.prescriptionContextItem.createMany({
        data:selectedItems.map(i=>({
          contextId:context.id,
          prescriptionItemId:i.id
        }))
      });
    }
    const saved=await tx.analysisResult.create({data:{prescriptionId:id,dataVersionId:version.id,prescriptionRevision:input.revision,highestLevel:published?verifiedResult.highestLevel:'UNKNOWN',totalIngredients:verifiedResult.totalIngredients,totalPairs:verifiedResult.totalPairs,evaluatedPairs:published?verifiedResult.verifiedPairs:0,unknownPairs:published?verifiedResult.unknownPairs:verifiedResult.totalPairs,inputSnapshot:snapshot as unknown as Prisma.InputJsonValue,resultSnapshot,engineVersion:'analysis-v3.3',processingMs:Date.now()-start,summary:resultSnapshot.notice,alerts:{create:alertsToStore.map(a=>({type:a.type,level:(published?a.level:'UNKNOWN') as AlertLevel,title:a.title,interactionId:a.interactionId??null,affectedItems:a.affectedItems??[],evidenceSnapshot:a.evidenceSnapshot as Prisma.InputJsonValue,description:a.description??null,recommendation:'recommendation' in a?a.recommendation??null:null}))}},include:{alerts:true,dataVersion:{select:versionSelect}}});
    const savedWithRelations=saved as typeof saved & {alerts:StoredAlert[]};
    return {...savedWithRelations,stale:false,assessmentSource,scopeSummary,checkedPairs,verifiedAssessment:verifiedResult,highestVerifiedLevel:verifiedResult.highestLevel,alerts:exposeAlertMetadata(savedWithRelations.alerts)};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:30000,maxWait:5000}).catch(e=>{if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2034')throw new ApiError(409,'REVISION_CONFLICT','Dữ liệu thay đổi đồng thời; hãy thử lại');throw e;});
}
export async function latestAnalysis(userId:PrescriptionOwner,id:string){
  const p=await db().prescription.findFirst({where:ownedPrescriptionWhere(userId,id),select:{id:true,profileId:true,revision:true,status:true,confirmedRevision:true}});
  if(!p)throw new ApiError(404,'PRESCRIPTION_NOT_FOUND','Không tìm thấy đơn thuốc');
  const a=await db().analysisResult.findFirst({where:{prescriptionId:id},orderBy:[{createdAt:'desc'},{id:'desc'}],include:{alerts:true,dataVersion:{select:versionSelect}}});
  if(!a)return null;
  const snap=a.inputSnapshot as {contexts?:{id:string;revision:number;activeItemIds?:string[]}[]};
  const contexts=snap.contexts??[];
  const rows=await db().prescription.findMany({where:{id:{in:contexts.map(c=>c.id)},...prescriptionOwnerWhere(userId)},select:{id:true,revision:true,confirmedRevision:true,status:true,items:{select:{id:true,usageStatus:true,isConfirmed:true}}}});
  const history=p.profileId?await db().prescription.findMany({where:{id:{not:id},profileId:p.profileId,...prescriptionOwnerWhere(userId),status:{in:['CONFIRMED','ANALYZED']}},select:{id:true,revision:true,confirmedRevision:true,status:true,items:{select:{id:true,usageStatus:true,isConfirmed:true}}}}):[];
  const currentActiveHistory=history.filter(row=>row.status!=='DRAFT'&&row.revision===row.confirmedRevision&&row.items.some(item=>item.usageStatus==='ACTIVE'&&item.isConfirmed));
  const expectedExistingIds=contexts.filter(context=>context.id!==id).map(context=>context.id).sort();
  const currentExistingIds=currentActiveHistory.map(row=>row.id).sort();
  const activeScopeChanged=expectedExistingIds.length!==currentExistingIds.length||expectedExistingIds.some((contextId,index)=>contextId!==currentExistingIds[index])||contexts.some(context=>{
    if(context.id===id)return false;
    const row=currentActiveHistory.find(current=>current.id===context.id);
    if(!row)return true;
    const expected=[...(context.activeItemIds??[])].sort();
    const actual=row.items.filter(item=>item.usageStatus==='ACTIVE'&&item.isConfirmed).map(item=>item.id).sort();
    return expected.length!==actual.length||expected.some((itemId,index)=>itemId!==actual[index]);
  });
  const stale=a.engineVersion!=='analysis-v3.3'||p.revision!==a.prescriptionRevision||p.status==='DRAFT'||!contexts.length||activeScopeChanged||contexts.some(c=>!rows.some(r=>r.id===c.id&&r.revision===c.revision&&r.confirmedRevision===r.revision&&r.status!=='DRAFT'));
  if(a.engineVersion!=='analysis-v3.3'){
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
        demo:Boolean((a.resultSnapshot as {demo?:boolean}|null)?.demo),
        obsolete:true,
        clinicalVerified:false,
        assessmentSource:'UNKNOWN',
        highestCandidateLevel:'UNKNOWN',
        highestVerifiedLevel:'UNKNOWN',
        verifiedPairs:0,
        notice:'Obsolete screening result. Re-analysis required.'
      }
    };
  }
  const resultSnapshot=a.resultSnapshot as {
    assessmentSource?:string;
    scopeSummary?:unknown;
    checkedPairs?:unknown;
    verifiedAssessment?:unknown;
    highestVerifiedLevel?:string;
  }|null;
  return {
    ...a,
    stale,
    assessmentSource:resultSnapshot?.assessmentSource??'UNKNOWN',
    scopeSummary:resultSnapshot?.scopeSummary??null,
    checkedPairs:resultSnapshot?.checkedPairs??[],
    verifiedAssessment:resultSnapshot?.verifiedAssessment??null,
    highestVerifiedLevel:resultSnapshot?.highestVerifiedLevel??'UNKNOWN',
    alerts:exposeAlertMetadata(a.alerts)
  };
}
