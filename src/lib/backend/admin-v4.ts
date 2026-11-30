import { z } from 'zod';
import { db } from './db';
import { requireAdmin, requireUser } from './auth';
import { ApiError, readJson, expectedRequestOrigin } from './http';
const pagination = z.object({
  versionId:z.string()
    .min(1).max(120)
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional(),

  reviewStatus:z.enum([
    'UNREVIEWED',
    'NEEDS_REVIEW',
    'VERIFIED',
    'REJECTED'
  ]).optional(),

  mappingStatus:z.enum([
    'UNMAPPED',
    'PARTIAL',
    'MAPPED',
    'NEEDS_REVIEW',
    'VERIFIED'
  ]).optional(),
 page:z.coerce.number().int().min(1).max(10000).default(1), limit:z.coerce.number().int().min(1).max(50).default(20), q:z.string().trim().max(100).default(''), level:z.enum(['RED','YELLOW','GREEN','UNKNOWN']).optional(), status:z.enum(['OPEN','IN_PROGRESS','RESOLVED','REJECTED']).optional() });
const feedbackStatus=z.enum(['OPEN','IN_PROGRESS','RESOLVED','REJECTED']);
const feedbackSelect={id:true,category:true,subject:true,content:true,status:true,response:true,createdAt:true,updatedAt:true} as const;
export async function adminList(resource:string, request:Request) {
  await requireAdmin();
  const p=pagination.parse(Object.fromEntries(new URL(request.url).searchParams));
  const opts={skip:(p.page-1)*p.limit,take:p.limit};
  const contains={contains:p.q,mode:'insensitive' as const};
  const orderBy={id:'asc' as const};
  const client=db();
  const result=async<T>(rows:Promise<T[]>, count:Promise<number>)=>{const [items,total]=await Promise.all([rows,count]);return {items,total,page:p.page,limit:p.limit};};
  if(resource==='users') { const where=p.q?{OR:[{email:contains},{name:contains}]}:{}; return result(client.user.findMany({...opts,where,orderBy,select:{id:true,email:true,name:true,role:true,isActive:true,createdAt:true}}),client.user.count({where})); }
  if(resource==='drugs') { const where=p.q?{OR:[{name:contains},{registrationNumber:contains}]}:{};return result(client.drug.findMany({...opts,where,orderBy,select:{id:true,code:true,name:true,registrationNumber:true,ingredientMappingStatus:true,isExpired:true,isWithdrawn:true,dataVersionId:true}}),client.drug.count({where})); }
  if(resource==='ingredients') { const where=p.q?{name:contains}:{};return result(client.activeIngredient.findMany({...opts,where,orderBy,select:{id:true,code:true,name:true,ddinterId:true,rxcui:true,dataVersionId:true}}),client.activeIngredient.count({where})); }
  if(resource==='interactions') { const where={
...(p.versionId?{
  dataVersionId:p.versionId
}:{}),
...(p.reviewStatus?{
  reviewStatus:p.reviewStatus
}:{}),
...(p.level?{level:p.level}:{}),...(p.q?{OR:[{ingredientA:{name:contains}},{ingredientB:{name:contains}}]}:{})};return result(client.drugInteraction.findMany({...opts,where,orderBy,select:{id:true,level:true,evidence:true,ingredientA:{select:{id:true,name:true}},ingredientB:{select:{id:true,name:true}},sourceLocator:true,
reviewStatus:true,
sourceSeverity:true,
mechanism:true,
clinicalEffect:true,
recommendation:true,
reviewNote:true,
reviewedAt:true,
updatedAt:true,
dataVersionId:true}}),client.drugInteraction.count({where})); }
  if(resource==='data-sources') {const where=p.q?{name:contains}:{};return result(client.dataSource.findMany({...opts,where,orderBy,select:{id:true,name:true,publisher:true,sourceType:true,citation:true,url:true,license:true}}),client.dataSource.count({where}));}
  if(resource==='data-versions') {const where=p.q?{version:contains}:{};return result(client.dataVersion.findMany({...opts,where,orderBy,select:{id:true,version:true,status:true,isCurrent:true,
description:true,
createdAt:true,
updatedAt:true,
publishedAt:true}}),client.dataVersion.count({where}));}
  if(resource==='imports') {const where=p.q?{name:contains}:{};return result(client.dataImportBatch.findMany({...opts,where,orderBy,select:{id:true,name:true,status:true,sourceId:true,dataVersionId:true,totalRecords:true,processedRecords:true,insertedRecords:true,failedRecords:true,reviewRecords:true,startedAt:true,completedAt:true}}),client.dataImportBatch.count({where}));}
  if(resource==='reviews') {const where={isVerified:false,...(p.q?{alias:contains}:{})};return result(client.activeIngredientAlias.findMany({...opts,where,orderBy,select:{id:true,ingredientId:true,alias:true,aliasType:true,sourceLocator:true,isVerified:true}}),client.activeIngredientAlias.count({where}));}
  if(resource==='feedback') {const where={...(p.status?{status:p.status}:{}),...(p.q?{OR:[{subject:contains},{category:contains}]}:{})};return result(client.feedback.findMany({...opts,where,orderBy,select:feedbackSelect}),client.feedback.count({where}));}
  if(resource==='audit-logs') {const where=p.q?{OR:[{action:contains},{entityType:contains}]}:{};return result(client.auditLog.findMany({...opts,where,orderBy,select:{id:true,actorId:true,action:true,entityType:true,entityId:true,createdAt:true}}),client.auditLog.count({where}));}

  const versionFilter=p.versionId
    ? {dataVersionId:p.versionId}
    : {};

  if(resource==='ingredient-mappings'){

    const where={

      ...versionFilter,

      reviewStatus:p.reviewStatus,

      ...(p.q?{

        OR:[

          {sourceIngredient:{name:contains}},

          {targetIngredient:{name:contains}}
        ]

      }:{})
    };

    return result(

      client.ingredientMapping.findMany({

        ...opts,

        where,

        orderBy,

        select:{

          id:true,

          dataVersionId:true,

          sourceIngredient:{
            select:{
              id:true,
              name:true
            }
          },

          targetIngredient:{
            select:{
              id:true,
              name:true
            }
          },

          matchMethod:true,

          matchScore:true,

          reviewStatus:true,

          reviewNote:true,

          sourceLocator:true,

          reviewedAt:true,

          updatedAt:true
        }
      }),

      client.ingredientMapping.count({where})
    );
  }

  if(resource==='drug-ingredients'){

    const where={

      mappingStatus:p.mappingStatus,

      ...(p.versionId?{

        drug:{
          dataVersionId:p.versionId
        }

      }:{}),

      ...(p.q?{

        OR:[

          {drug:{name:contains}},

          {ingredient:{name:contains}}
        ]

      }:{})
    };

    return result(

      client.drugIngredient.findMany({

        ...opts,

        where,

        orderBy,

        select:{

          id:true,

          drug:{
            select:{
              id:true,
              name:true,
              dataVersionId:true
            }
          },

          ingredient:{
            select:{
              id:true,
              name:true
            }
          },

          strengthText:true,

          strengthValue:true,

          strengthUnit:true,

          denominatorValue:true,

          denominatorUnit:true,

          substanceForm:true,

          mappingStatus:true,

          reviewedAt:true
        }
      }),

      client.drugIngredient.count({where})
    );
  }

  if(resource==='dosage-rules'){

    const where={

      ...versionFilter,

      reviewStatus:p.reviewStatus,

      ...(p.q?{

        ingredient:{
          name:contains
        }

      }:{})
    };

    return result(

      client.dosageRule.findMany({

        ...opts,

        where,

        orderBy,

        select:{

          id:true,

          dataVersionId:true,

          ingredient:{
            select:{
              id:true,
              name:true
            }
          },

          route:true,

          dosageForm:true,

          population:true,

          maxDailyDose:true,

          maxSingleDose:true,

          doseUnit:true,

          reviewStatus:true,

          sourceLocator:true,

          reviewedAt:true,

          updatedAt:true
        }
      }),

      client.dosageRule.count({where})
    );
  }

  if(resource==='drug-documents'){

    const where={

      ...(p.versionId?{

        drugs:{
          dataVersionId:p.versionId
        }

      }:{}),

      ...(p.q?{

        OR:[

          {title:contains},

          {drugs:{name:contains}}
        ]

      }:{})
    };

    return result(

      client.drugDocument.findMany({

        ...opts,

        where,

        orderBy,

        select:{

          id:true,

          drugId:true,

          documentType:true,

          title:true,

          url:true,

          sourceLocator:true,

          sourceId:true,

          updatedAt:true
        }
      }),

      client.drugDocument.count({where})
    );
  }

  if(resource==='clinical-information'){

    const where={

      reviewStatus:p.reviewStatus,

      ...(p.versionId?{

        drugs:{
          dataVersionId:p.versionId
        }

      }:{}),

      ...(p.q?{

        drugs:{
          name:contains,

          ...(p.versionId?{
            dataVersionId:p.versionId
          }:{})
        }

      }:{})
    };

    return result(

      client.drugClinicalInformation.findMany({

        ...opts,

        where,

        orderBy,

        select:{

          id:true,

          drugId:true,

          sourceId:true,

          sourceLocator:true,

          indications:true,

          contraindications:true,

          adverseEffects:true,

          warnings:true,

          dosageInstructions:true,

          reviewStatus:true,

          reviewedAt:true,

          updatedAt:true
        }
      }),

      client.drugClinicalInformation.count({where})
    );
  }

  if(resource==='drug-aliases'){

    const where={

      ...(p.versionId?{

        drug:{
          dataVersionId:p.versionId
        }

      }:{}),

      ...(p.q?{

        OR:[

          {alias:contains},

          {drug:{name:contains}}
        ]

      }:{})
    };

    return result(

      client.drugAlias.findMany({

        ...opts,

        where,

        orderBy,

        select:{

          id:true,

          drugId:true,

          alias:true,

          aliasNormalized:true,

          aliasType:true
        }
      }),

      client.drugAlias.count({where})
    );
  }

  throw new ApiError(404,'NOT_FOUND','Resource not found');
}
function checkOrigin(r:Request){if(r.headers.get('origin')!==expectedRequestOrigin(r))throw new ApiError(403,'ORIGIN_DENIED','Invalid origin');}
export async function createFeedback(r:Request){const user=await requireUser();checkOrigin(r);const input=z.object({category:z.string().trim().min(1).max(60),subject:z.string().trim().max(150).optional(),content:z.string().trim().min(1).max(2000)}).strict().parse(await readJson(r));return db().feedback.create({data:{...input,userId:user.id},select:feedbackSelect});}
export async function ownFeedback(r:Request){const user=await requireUser();const p=pagination.parse(Object.fromEntries(new URL(r.url).searchParams));const where={userId:user.id};const [items,total]=await Promise.all([db().feedback.findMany({where,skip:(p.page-1)*p.limit,take:p.limit,orderBy:{createdAt:'desc'},select:feedbackSelect}),db().feedback.count({where})]);return {items,total,page:p.page,limit:p.limit};}
export async function updateFeedback(id:string,r:Request){const actor=await requireAdmin();checkOrigin(r);const input=z.object({status:feedbackStatus,response:z.string().trim().max(2000).optional(),expectedUpdatedAt:z.string().datetime({offset:true})}).strict().parse(await readJson(r));return db().$transaction(async tx=>{const before=await tx.feedback.findUnique({where:{id},select:{status:true,updatedAt:true}});if(!before)throw new ApiError(404,'NOT_FOUND','Feedback not found');if(before.updatedAt.toISOString()!==new Date(input.expectedUpdatedAt).toISOString())throw new ApiError(409,'STALE_FEEDBACK','Feedback changed');const changed=await tx.feedback.updateMany({where:{id,updatedAt:before.updatedAt},data:{status:input.status,response:input.response,updatedAt:new Date(Math.max(Date.now(),before.updatedAt.getTime()+1))}});if(changed.count!==1)throw new ApiError(409,'STALE_FEEDBACK','Feedback changed');await tx.auditLog.create({data:{actorId:actor.id,action:'UPDATE_FEEDBACK',entityType:'Feedback',entityId:id,changeData:{beforeStatus:before.status,afterStatus:input.status}}});return tx.feedback.findUniqueOrThrow({where:{id},select:feedbackSelect});});}
