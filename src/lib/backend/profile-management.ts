import { z } from 'zod';
import { Prisma } from '@/generated/prisma/client';
import { db } from './db';
import { ApiError } from './http';
import { profileSchema } from './prescriptions';
import { removePrivateImages } from './private-image-cleanup';

const select = {
  id: true,
  name: true,
  relation: true,
  birthDate: true
} as const;

export const updateProfileSchema = profileSchema
  .partial()
  .strict()
  .refine(
    value => Object.keys(value).length > 0,
    'At least one field is required'
  );

const recentAnalysisSelect = {
  id: true,
  highestLevel: true,
  createdAt: true
} as const;

const riskRank: Record<string,number> = {
  UNKNOWN: 0,
  GREEN: 1,
  YELLOW: 2,
  RED: 3
};

export function summarizeRiskLevels(levels: readonly (string|null|undefined)[]) {
  let highest: string|null=null;
  for(const level of levels) {
    if(level && (highest===null || (riskRank[level]??-1)>(riskRank[highest]??-1))) highest=level;
  }
  return highest;
}

export function assertProfileCanBeDeleted(profileCount:number,prescriptionCount:number) {
  if(profileCount<=1) {
    throw new ApiError(409,'LAST_PROFILE','Không thể xóa hồ sơ duy nhất của tài khoản');
  }
  if(prescriptionCount>0) {
    throw new ApiError(409,'PROFILE_HAS_PRESCRIPTIONS','Không thể xóa hồ sơ đang có đơn thuốc; hãy xử lý các đơn thuốc trước');
  }
}

export async function listProfiles(userId:string) {
  const p=db();
  const [profiles,activeRows]=await Promise.all([
    p.profile.findMany({
      where:{userId},
      select:{
        ...select,
        _count:{select:{prescriptions:true}},
        prescriptions:{select:{analysisResults:{orderBy:[{createdAt:'desc'},{id:'desc'}],take:1,select:recentAnalysisSelect}}}
      },
      orderBy:{createdAt:'asc'}
    }),
    p.$queryRaw<Array<{profileId:string;count:bigint}>>(Prisma.sql`
      SELECT pr.id AS "profileId",count(pi.id) AS count
      FROM profiles pr
      LEFT JOIN prescriptions rx ON rx."profileId"=pr.id
      LEFT JOIN prescription_items pi ON pi."prescriptionId"=rx.id AND pi."usageStatus"='ACTIVE'::"MedicationUsageStatus"
      WHERE pr."userId"=${userId}
      GROUP BY pr.id
    `)
  ]);
  const activeByProfile=new Map(activeRows.map(row=>[row.profileId,Number(row.count)]));
  return profiles.map(profile=>({
    id:profile.id,
    name:profile.name,
    relation:profile.relation,
    birthDate:profile.birthDate,
    prescriptionCount:profile._count.prescriptions,
    activeMedicationCount:activeByProfile.get(profile.id)??0,
    recentRiskLevel:summarizeRiskLevels(profile.prescriptions.flatMap(rx=>rx.analysisResults.map(result=>result.highestLevel)))
  }));
}

export async function getProfile(
  userId: string,
  id: string
) {
  const profile = await db().profile.findFirst({
    where: { id, userId },
    select:{
      ...select,
      prescriptions:{
        select:{
          id:true,
          analysisResults:{orderBy:[{createdAt:'desc'},{id:'desc'}],take:1,select:recentAnalysisSelect}
        }
      }
    }
  });

  if (!profile) {
    throw new ApiError(
      404,
      'PROFILE_NOT_FOUND',
      'Khong tim thay ho so'
    );
  }

  const p=db();
  const activeMedicationCount=await p.prescriptionItem.count({
    where:{usageStatus:'ACTIVE',prescription:{profileId:id,profile:{userId}}}
  });
  const recentAnalysisRows=profile.prescriptions.flatMap(prescription=>prescription.analysisResults.map(result=>({
    ...result,
    prescriptionId:prescription.id
  })));
  const analysisToPrescription=new Map(recentAnalysisRows.map(result=>[result.id,result.prescriptionId]));
  const analysisIds=recentAnalysisRows.map(result=>result.id);
  const alerts=analysisIds.length?await p.analysisAlert.findMany({
    where:{analysisResultId:{in:analysisIds}},
    select:{id:true,analysisResultId:true,type:true,level:true,title:true,description:true,recommendation:true,createdAt:true},
    orderBy:[{createdAt:'desc'},{id:'desc'}]
  }):[];
  return {
    id:profile.id,
    name:profile.name,
    relation:profile.relation,
    birthDate:profile.birthDate,
    prescriptionCount:profile.prescriptions.length,
    activeMedicationCount,
    recentRiskLevel:summarizeRiskLevels(recentAnalysisRows.map(result=>result.highestLevel)),
    recentAlerts:alerts.map(alert=>({
      ...alert,
      prescriptionId:analysisToPrescription.get(alert.analysisResultId)??null
    }))
  };
}

export async function updateProfile(
  userId: string,
  id: string,
  input: z.infer<typeof updateProfileSchema>
) {
  return db().$transaction(async tx => {

    const result = await tx.profile.updateMany({
      where: { id, userId },

      data: {
        name: input.name,
        relation: input.relation,

        birthDate:
          input.birthDate === undefined
            ? undefined
            : input.birthDate === null
              ? null
              : new Date(
                  input.birthDate +
                  'T00:00:00.000Z'
                )
      }
    });

    if (result.count !== 1) {
      throw new ApiError(
        404,
        'PROFILE_NOT_FOUND',
        'Khong tim thay ho so'
      );
    }

    return tx.profile.findUniqueOrThrow({
      where: { id },
      select
    });
  });
}

export async function deleteProfile(
  userId: string,
  id: string
) {
  const keys = await db().$transaction(async tx => {

    const profile = await tx.profile.findFirst({
      where: { id, userId },

      select: {
        id: true,
        _count:{select:{prescriptions:true}}
      }
    });

    if (!profile) {
      throw new ApiError(
        404,
        'PROFILE_NOT_FOUND',
        'Khong tim thay ho so'
      );
    }

    const profileCount=await tx.profile.count({where:{userId}});
    assertProfileCanBeDeleted(profileCount,profile._count.prescriptions);

    const result = await tx.profile.deleteMany({
      where: { id, userId }
    });

    if (result.count !== 1) {
      throw new ApiError(
        409,
        'PROFILE_CHANGED',
        'Ho so da thay doi'
      );
    }

    return [];

  }, {
    isolationLevel: 'Serializable'
  });

  const imageCleanup = await removePrivateImages(keys);

  return {
    deleted: true,
    id,
    imageCleanup
  };
}
