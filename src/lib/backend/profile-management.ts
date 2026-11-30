import { z } from 'zod';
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

export async function getProfile(
  userId: string,
  id: string
) {
  const profile = await db().profile.findFirst({
    where: { id, userId },
    select
  });

  if (!profile) {
    throw new ApiError(
      404,
      'PROFILE_NOT_FOUND',
      'Khong tim thay ho so'
    );
  }

  return profile;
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

        prescriptions: {
          select: {
            imageKey: true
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

    return profile.prescriptions.map(
      item => item.imageKey
    );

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
