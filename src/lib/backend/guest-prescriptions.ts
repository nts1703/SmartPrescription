import { z } from 'zod';

import { db } from './db';
import { ApiError } from './http';

import {
  createSchema,
  getPrescription
} from './prescriptions';

import {
  activeGuestWhere,
  prescriptionOwnerWhere
} from './prescription-access';

export const guestCreateSchema =
  createSchema.omit({
    profileId: true,
    defaultUsageStatus: true
  }).strict();

export async function createGuestPrescription(
  guestSessionId: string,
  input: z.infer<typeof guestCreateSchema>
) {

  const created = await db().$transaction(async tx => {

    const now = new Date();

    // Lock and validate the guest session before
    // creating a prescription in the same transaction.

    const session = await tx.guestSession.updateMany({

      where: activeGuestWhere(
        guestSessionId,
        now
      ),

      data: {
        lastActivityAt: now
      }
    });

    if (session.count !== 1) {

      throw new ApiError(
        401,
        'GUEST_SESSION_EXPIRED',
        'Guest session expired'
      );
    }

    const count = await tx.prescription.count({

      where: {
        guestSessionId
      }
    });

    if (count >= 10) {

      throw new ApiError(
        409,
        'GUEST_PRESCRIPTION_LIMIT',
        'Maximum ten temporary prescriptions'
      );
    }

    return tx.prescription.create({

      data: {
        title: input.title,
        hospitalName: input.hospitalName,
        doctorName: input.doctorName,

        prescriptionDate:
          input.prescriptionDate
            ? new Date(
                input.prescriptionDate +
                'T00:00:00.000Z'
              )
            : null,

        guestSessionId
      },

      select: {
        id: true
      }
    });
  });

  return getPrescription(
    { guestSessionId },
    created.id
  );
}

export async function listGuestPrescriptions(
  guestSessionId: string
) {

  return db().prescription.findMany({

    where: prescriptionOwnerWhere({
      guestSessionId
    }),

    select: {
      id: true,
      title: true,
      status: true,
      revision: true,
      createdAt: true,
      updatedAt: true
    },

    orderBy: [
      { createdAt: 'desc' },
      { id: 'desc' }
    ],

    take: 10
  });
}
