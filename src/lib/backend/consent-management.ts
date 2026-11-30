import { z } from 'zod';
import { Prisma } from '@/generated/prisma/client';
import { db } from './db';
import { ApiError } from './http';
import { removePrivateImages } from './private-image-cleanup';

import {
  CONSENT_VERSION,
  consentSchema
} from './identity-policy';

export async function getConsents(userId: string) {

  const rows = await db().consent.findMany({

    where: {
      userId,
      version: CONSENT_VERSION,
      withdrawnAt: null,
      consentType: {
        in: ['TERMS', 'IMAGE_STORAGE']
      }
    },

    select: {
      consentType: true
    }
  });

  return {
    version: CONSENT_VERSION,

    termsAccepted:
      rows.some(r => r.consentType === 'TERMS'),

    imageStorageAccepted:
      rows.some(r => r.consentType === 'IMAGE_STORAGE')
  };
}

export async function updateConsent(
  userId: string,
  input: z.infer<typeof consentSchema>
) {

  const imageKeys = await db().$transaction(async tx => {

    await tx.$queryRaw`
      SELECT id FROM public.users
      WHERE id=${userId}
      FOR UPDATE
    `;

    const where = {
      userId,
      consentType: input.consentType,
      version: input.version,
      withdrawnAt: null
    };

    if (input.accepted) {

      const existing = await tx.consent.findFirst({
        where,
        select: { id: true }
      });

      if (!existing) {

        await tx.consent.create({
          data: {
            userId,
            consentType: input.consentType,
            version: input.version
          }
        });
      }

    } else {

      await tx.consent.updateMany({
        where,

        data: {
          withdrawnAt: new Date()
        }
      });
    }

    if (
      !input.accepted &&
      input.consentType === 'IMAGE_STORAGE'
    ) {

      const images = await tx.prescription.findMany({

        where: {
          profile: { userId },
          imageKey: { not: null }
        },

        select: {
          imageKey: true
        }
      });

      await tx.prescription.updateMany({

        where: {
          profile: { userId },
          imageKey: { not: null }
        },

        data: {
          imageKey: null
        }
      });

      return images.map(p => p.imageKey);
    }

    return [];

  }, {
    isolationLevel: 'Serializable'

  }).catch(error => {

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2034'
    ) {
      throw new ApiError(
        409,
        'CONSENT_CONFLICT',
        'Consent changed concurrently'
      );
    }

    throw error;
  });

  const imageCleanup = await removePrivateImages(
    imageKeys
  );

  return {
    ...await getConsents(userId),
    imageCleanup
  };
}
