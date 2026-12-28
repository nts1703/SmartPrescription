import {Prisma} from '@/generated/prisma/client';

import {db} from './db';

import {ApiError} from './http';

import {
  ownedPrescriptionWhere
} from './prescription-access';

import {
  historyQuerySchema
} from './history-policy';

import {
  removePrivateImages
} from './private-image-cleanup';

export async function listHistory(
  userId:string,
  params:URLSearchParams
){

  const q=historyQuerySchema.parse(
    Object.fromEntries(params)
  );

  const statusFilter:
    Prisma.PrescriptionWhereInput=

    q.status

      ? {status:q.status}

      : {
          status:{
            in:['CONFIRMED','ANALYZED']
          }
        };

  const where:Prisma.PrescriptionWhereInput={

    profile:{userId},

    guestSessionId:null,

    profileId:q.profileId,

    confirmedRevision:{
      equals:db().prescription.fields.revision
    },

    ...statusFilter,

    ...(
      q.from||q.to

        ? {

          prescriptionDate:{

            gte:q.from
              ? new Date(
                q.from+'T00:00:00.000Z'
              )
              : undefined,

            lte:q.to
              ? new Date(
                q.to+'T00:00:00.000Z'
              )
              : undefined
          }
        }

        : {}
    ),

    ...(
      q.q

        ? {

          OR:[

            {
              title:{
                contains:q.q,
                mode:'insensitive'
              }
            },

            {
              hospitalName:{
                contains:q.q,
                mode:'insensitive'
              }
            },

            {
              doctorName:{
                contains:q.q,
                mode:'insensitive'
              }
            },

            {
              items:{
                some:{
                  drugName:{
                    contains:q.q,
                    mode:'insensitive'
                  }
                }
              }
            }
          ]
        }

        : {}
    )
  };

  const [items,total]=

    await db().$transaction([

      db().prescription.findMany({

        where,

        select:{

          id:true,

          profileId:true,

          title:true,

          hospitalName:true,

          doctorName:true,

          prescriptionDate:true,

          revision:true,

          confirmedRevision:true,

          status:true,

          createdAt:true,

          updatedAt:true,

          _count:{
            select:{items:true}
          }
        },

        orderBy:[

          {createdAt:'desc'},

          {id:'desc'}
        ],

        skip:(q.page-1)*q.limit,

        take:q.limit
      }),

      db().prescription.count({
        where
      })
    ]);

  return {

    items,

    pagination:{

      page:q.page,

      limit:q.limit,

      total,

      totalPages:Math.ceil(
        total/q.limit
      )
    }
  };
}

export async function listActiveMedications(

  userId:string,

  profileId:string
){

  const profile=
    await db().profile.findFirst({

      where:{
        id:profileId,
        userId
      },

      select:{id:true}
    });

  if(!profile){

    throw new ApiError(

      404,

      'PROFILE_NOT_FOUND',

      'Profile was not found'
    );
  }

  const items=
    await db().prescriptionItem.findMany({

      where:{

        isConfirmed:true,

        usageStatus:'ACTIVE',

        prescription:{

          profileId,

          profile:{userId},

          guestSessionId:null,

          status:{

            in:[
              'CONFIRMED',
              'ANALYZED'
            ]
          },

          confirmedRevision:{

            equals:
              db().prescription.fields.revision
          }
        }
      },

      select:{

        id:true,

        prescriptionId:true,

        drugId:true,

        drugName:true,

        strengthText:true,

        usageStatus:true,

        dosePerIntake:true,

        doseUnit:true,

        frequencyPerDay:true,

        durationDays:true,

        usageText:true,

        prescription:{

          select:{

            title:true,

            prescriptionDate:true,

            confirmedAt:true,

            revision:true
          }
        }
      },

      orderBy:[

        {createdAt:'desc'},

        {id:'desc'}
      ],

      take:101
    });

  return {

    items:items.slice(0,100),

    truncated:items.length>100
  };
}

export async function deletePrescriptionHistory(

  userId:string,

  id:string,

  revision:number
){

  const cleanup=await db().$transaction(

    async tx=>{

      const where=
        ownedPrescriptionWhere(
          userId,id
        );

      const current=
        await tx.prescription.findFirst({

          where,

          select:{

            id:true,

            revision:true,

            imageKey:true
          }
        });

      if(!current){

        throw new ApiError(

          404,

          'PRESCRIPTION_NOT_FOUND',

          'Prescription was not found'
        );
      }

      if(current.revision!==revision){

        throw new ApiError(

          409,

          'REVISION_CONFLICT',

          'Prescription revision changed'
        );
      }

      const deleted=
        await tx.prescription.deleteMany({

          where:{
            ...where,
            revision
          }
        });

      if(deleted.count!==1){

        throw new ApiError(

          409,

          'REVISION_CONFLICT',

          'Prescription changed'
        );
      }

      return current.imageKey;

    },

    {
      isolationLevel:'Serializable'
    }

  ).catch(error=>{

    if(
      error instanceof
        Prisma.PrismaClientKnownRequestError &&

      error.code==='P2034'
    ){

      throw new ApiError(

        409,

        'REVISION_CONFLICT',

        'Concurrent prescription modification'
      );
    }

    throw error;
  });

  const imageCleanup=
    await removePrivateImages(
      [cleanup]
    );

  return {

    deleted:true,

    imageCleanup,

    cleanupComplete:
      imageCleanup.cleanupComplete
  };
}
