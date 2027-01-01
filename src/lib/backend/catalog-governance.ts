import {Prisma} from '@/generated/prisma/client';

import {db} from './db';

import {requireAdmin} from './auth';

import {
  ApiError,
  readJson
} from './http';

import {
  requireMutationOrigin
} from './identity-policy';

import {
  governanceSchema,
  canChangeVersionStatus,
  canReviewVersion,
  reviewTimestampMatches,
  validateInteractionEvidence,
  canSubmitForReview
} from './catalog-governance-policy';

import {
  idSchema
} from './prescriptions';

async function countsForReview(

  tx:Prisma.TransactionClient,

  dataVersionId:string
){

  const [

    drugs,

    ingredients,

    imports,

    incompleteImports

  ]=await Promise.all([

    tx.drug.count({
      where:{dataVersionId}
    }),

    tx.activeIngredient.count({
      where:{dataVersionId}
    }),

    tx.dataImportBatch.count({
      where:{dataVersionId}
    }),

    tx.dataImportBatch.count({

      where:{

        dataVersionId,

        status:{
          not:'COMPLETED'
        }
      }
    })
  ]);

  return {

    drugs,

    ingredients,

    imports,

    incompleteImports
  };
}

export async function catalogReadiness(
  rawId:string|null
){

  await requireAdmin();

  const id=idSchema.parse(rawId);

  return db().$transaction(
    async tx=>{

      const version=
        await tx.dataVersion.findUnique({

          where:{id},

          select:{

            id:true,

            version:true,

            status:true,

            isCurrent:true,

            updatedAt:true
          }
        });

      if(!version){

        throw new ApiError(

          404,

          'VERSION_NOT_FOUND',

          'Catalog version not found'
        );
      }

      const base=
        await countsForReview(tx,id);

      const [

        drugsWithoutIngredients,

        unverifiedLinks,

        unverifiedMappings,

        interactions,

        unverifiedInteractions,

        dosageRules,

        verifiedDosageRules,

        documentsWithoutSource

      ]=await Promise.all([

        tx.drug.count({

          where:{

            dataVersionId:id,

            isActive:true,

            ingredients:{
              none:{}
            }
          }
        }),

        tx.drugIngredient.count({

          where:{

            drug:{
              dataVersionId:id
            },

            mappingStatus:{
              not:'VERIFIED'
            }
          }
        }),

        tx.ingredientMapping.count({

          where:{

            dataVersionId:id,

            reviewStatus:{
              not:'VERIFIED'
            }
          }
        }),

        tx.drugInteraction.count({

          where:{
            dataVersionId:id
          }
        }),

        tx.drugInteraction.count({

          where:{

            dataVersionId:id,

            reviewStatus:{
              not:'VERIFIED'
            }
          }
        }),

        tx.dosageRule.count({

          where:{
            dataVersionId:id
          }
        }),

        tx.dosageRule.count({

          where:{

            dataVersionId:id,

            reviewStatus:'VERIFIED'
          }
        }),

        tx.drugDocument.count({

          where:{

            drugs:{
              dataVersionId:id
            },

            OR:[

              {sourceLocator:null},

              {sourceLocator:''}
            ]
          }
        })
      ]);

      const counts={

        ...base,

        drugsWithoutIngredients,

        unverifiedLinks,

        unverifiedMappings,

        interactions,

        unverifiedInteractions,

        dosageRules,

        verifiedDosageRules,

        documentsWithoutSource
      };

      const blockers:string[]=[];

      if(!canSubmitForReview(base)){

        blockers.push(
          'INCOMPLETE_CATALOG_IMPORT'
        );
      }

      if(drugsWithoutIngredients){

        blockers.push(
          'MISSING_DRUG_INGREDIENTS'
        );
      }

      if(unverifiedLinks){

        blockers.push(
          'UNVERIFIED_DRUG_INGREDIENTS'
        );
      }

      if(unverifiedMappings){

        blockers.push(
          'UNREVIEWED_OR_REJECTED_MAPPINGS'
        );
      }

      if(
        !interactions ||
        unverifiedInteractions
      ){

        blockers.push(
          'INTERACTION_REVIEW_INCOMPLETE'
        );
      }

      if(documentsWithoutSource){

        blockers.push(
          'DOCUMENT_SOURCE_MISSING'
        );
      }

      return {

        version,

        counts,

        readyForReview:
          canSubmitForReview(base),

        blockers,

        dosageAvailable:
          verifiedDosageRules>0,

        publicationEnabled:false,

        readyForPublication:false,

        notice:

          'Diagnostic review only. Publication requires a separate approval workflow.'
      };

    },

    {

      isolationLevel:'RepeatableRead',

      timeout:30000
    }
  );
}

async function requireReviewVersion(

  tx:Prisma.TransactionClient,

  id:string
){

  const version=
    await tx.dataVersion.findUnique({

      where:{id},

      select:{status:true}
    });

  if(

    !version ||

    !canReviewVersion(
      version.status
    )

  ){

    throw new ApiError(

      409,

      'VERSION_NOT_IN_REVIEW',

      'Catalog must be in review'
    );
  }
}

export async function mutateCatalog(
  request:Request
){

  const actor=await requireAdmin();

  requireMutationOrigin(request);

  const input=governanceSchema.parse(
    await readJson(request)
  );

  return db().$transaction(

    async tx=>{

      const authorized=
        await tx.user.findFirst({

          where:{

            id:actor.id,

            role:'ADMIN',

            isActive:true
          },

          select:{id:true}
        });

      if(!authorized){

        throw new ApiError(

          403,

          'FORBIDDEN',

          'Administrator required'
        );
      }

      async function audit(

        action:string,

        entityType:string,

        entityId:string,

        changeData:Prisma.InputJsonValue

      ){

        await tx.auditLog.create({

          data:{

            actorId:actor.id,

            action,

            entityType,

            entityId,

            changeData
          }
        });
      }

      if(input.action==='CREATE_VERSION'){

        const created=
          await tx.dataVersion.create({

            data:{

              version:input.version,

              description:input.description,

              status:'DRAFT',

              isCurrent:false
            }
          });

        await audit(

          'CREATE_CATALOG_VERSION',

          'DataVersion',

          created.id,

          {status:'DRAFT'}
        );

        return created;
      }

      if(
        input.action===
          'CHANGE_VERSION_STATUS'
      ){

        const before=
          await tx.dataVersion.findUnique({

            where:{
              id:input.versionId
            }
          });

        if(!before){

          throw new ApiError(

            404,

            'VERSION_NOT_FOUND',

            'Catalog version not found'
          );
        }

        if(

          !reviewTimestampMatches(

            before.updatedAt,

            input.expectedUpdatedAt
          ) ||

          !canChangeVersionStatus(

            before.status,

            input.status
          )

        ){

          throw new ApiError(

            409,

            'INVALID_VERSION_TRANSITION',

            'Invalid or stale version transition'
          );
        }

        if(input.status==='IN_REVIEW'){

          const counts=
            await countsForReview(
              tx,before.id
            );

          if(!canSubmitForReview(counts)){

            throw new ApiError(

              409,

              'INCOMPLETE_CATALOG',

              'Complete catalog import before review'
            );
          }
        }

        const changed=
          await tx.dataVersion.updateMany({

            where:{

              id:before.id,

              status:before.status,

              updatedAt:before.updatedAt
            },

            data:{

              status:input.status,

              updatedAt:new Date(
                Math.max(

                  Date.now(),

                  before.updatedAt.getTime()+1
                )
              )
            }
          });

        if(changed.count!==1){

          throw new ApiError(

            409,

            'STALE_VERSION',

            'Catalog version changed'
          );
        }

        await audit(

          'CHANGE_CATALOG_STATUS',

          'DataVersion',

          before.id,

          {

            before:before.status,

            after:input.status
          }
        );

        return tx.dataVersion.findUniqueOrThrow({

          where:{id:before.id}
        });
      }

      if(input.action==='REVIEW_MAPPING'){

        const before=
          await tx.ingredientMapping.findUnique({

            where:{id:input.id}
          });

        if(!before){

          throw new ApiError(

            404,

            'MAPPING_NOT_FOUND',

            'Mapping not found'
          );
        }

        await requireReviewVersion(
          tx,before.dataVersionId
        );

        if(!reviewTimestampMatches(

          before.updatedAt,

          input.expectedUpdatedAt

        )){

          throw new ApiError(

            409,

            'STALE_REVIEW',

            'Mapping changed'
          );
        }

        const changed=
          await tx.ingredientMapping.updateMany({

            where:{

              id:before.id,

              updatedAt:before.updatedAt
            },

            data:{

              reviewStatus:input.reviewStatus,

              reviewNote:input.note,

              sourceLocator:input.sourceLocator,

              reviewedById:actor.id,

              reviewedAt:new Date(),

              updatedAt:new Date(
                Math.max(

                  Date.now(),

                  before.updatedAt.getTime()+1
                )
              )
            }
          });

        if(changed.count!==1){

          throw new ApiError(

            409,

            'STALE_REVIEW',

            'Mapping changed'
          );
        }

        await audit(

          'REVIEW_INGREDIENT_MAPPING',

          'IngredientMapping',

          before.id,

          {

            before:before.reviewStatus,

            after:input.reviewStatus,

            dataVersionId:
              before.dataVersionId
          }
        );

        return tx.ingredientMapping
          .findUniqueOrThrow({

            where:{id:before.id}
          });
      }

      if(input.action==='REVIEW_DRUG_INGREDIENT'){

        const before=await tx.drugIngredient.findUnique({
          where:{id:input.id},
          select:{id:true,drugId:true,mappingStatus:true,reviewedAt:true,drug:{select:{dataVersionId:true}}}
        });

        if(!before){
          throw new ApiError(404,'DRUG_INGREDIENT_NOT_FOUND','Drug ingredient link not found');
        }

        await requireReviewVersion(tx,before.drug.dataVersionId);

        const expected=input.expectedReviewedAt===null
          ? null
          : new Date(input.expectedReviewedAt).getTime();
        const stored=before.reviewedAt?.getTime()??null;
        if(stored!==expected){
          throw new ApiError(409,'STALE_REVIEW','Drug ingredient link changed');
        }

        const changed=await tx.drugIngredient.updateMany({
          where:{id:before.id,reviewedAt:before.reviewedAt},
          data:{
            mappingStatus:input.mappingStatus,
            reviewedById:actor.id,
            reviewedAt:new Date()
          }
        });
        if(changed.count!==1){
          throw new ApiError(409,'STALE_REVIEW','Drug ingredient link changed');
        }

        await audit('REVIEW_DRUG_INGREDIENT','DrugIngredient',before.id,{
          before:before.mappingStatus,
          after:input.mappingStatus,
          dataVersionId:before.drug.dataVersionId,
          sourceLocator:input.sourceLocator,
          note:input.note
        });

        return tx.drugIngredient.findUniqueOrThrow({where:{id:before.id}});
      }

      if(input.action==='REVIEW_INTERACTION'){

        const before=
          await tx.drugInteraction.findUnique({

            where:{id:input.id}
          });

        if(!before){

          throw new ApiError(

            404,

            'INTERACTION_NOT_FOUND',

            'Interaction not found'
          );
        }

        await requireReviewVersion(
          tx,before.dataVersionId
        );

        if(!reviewTimestampMatches(

          before.updatedAt,

          input.expectedUpdatedAt

        )){

          throw new ApiError(

            409,

            'STALE_REVIEW',

            'Interaction changed'
          );
        }

        const evidence={

          level:before.level,

          evidence:before.evidence,

          sourceSeverity:input.sourceSeverity===undefined
            ? before.sourceSeverity
            : input.sourceSeverity,

          sourceLocator:
            input.sourceLocator,

          mechanism:
            input.mechanism??before.mechanism,

          clinicalEffect:
            input.clinicalEffect??
              before.clinicalEffect,

          recommendation:
            input.recommendation??
              before.recommendation
        };

        if(

          input.reviewStatus==='VERIFIED' &&

          !validateInteractionEvidence(
            evidence
          )

        ){

          throw new ApiError(

            422,

            'INSUFFICIENT_REVIEW_EVIDENCE',

            'Interaction evidence is incomplete'
          );
        }

        if(

          before.level==='GREEN' &&

          input.reviewStatus!=='VERIFIED'

        ){

          throw new ApiError(

            409,

            'GREEN_REVIEW_PROTECTED',

            'A separate evidence correction is required'
          );
        }

        const changed=
          await tx.drugInteraction.updateMany({

            where:{

              id:before.id,

              updatedAt:before.updatedAt
            },

            data:{

              reviewStatus:input.reviewStatus,

              reviewNote:input.note,

              sourceLocator:
                evidence.sourceLocator,

              mechanism:evidence.mechanism,

              clinicalEffect:
                evidence.clinicalEffect,

              recommendation:
                evidence.recommendation,

              sourceSeverity:
                evidence.sourceSeverity,

              reviewedById:actor.id,

              reviewedAt:new Date(),

              updatedAt:new Date(
                Math.max(

                  Date.now(),

                  before.updatedAt.getTime()+1
                )
              )
            }
          });

        if(changed.count!==1){

          throw new ApiError(

            409,

            'STALE_REVIEW',

            'Interaction changed'
          );
        }

        await audit(

          'REVIEW_DRUG_INTERACTION',

          'DrugInteraction',

          before.id,

          {

            before:before.reviewStatus,

            after:input.reviewStatus,

            dataVersionId:
              before.dataVersionId
          }
        );

        return tx.drugInteraction
          .findUniqueOrThrow({

            where:{id:before.id}
          });
      }

      throw new ApiError(

        400,

        'INVALID_ACTION',

        'Unsupported catalog action'
      );

    },

    {

      isolationLevel:'Serializable',

      timeout:30000
    }

  ).catch(error=>{

    if(

      error instanceof
        Prisma.PrismaClientKnownRequestError &&

      ['P2002','P2034'].includes(
        error.code
      )

    ){

      throw new ApiError(

        409,

        'CATALOG_CONFLICT',

        'Duplicate or concurrent catalog update'
      );
    }

    throw error;
  });
}
