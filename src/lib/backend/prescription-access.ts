import type { Prisma } from '@/generated/prisma/client';

import { CONSENT_VERSION } from './identity-policy';

import {
  IDLE_TIMEOUT_MS
} from './guest-session.mjs';

export type PrescriptionOwner =
  string |
  {
    guestSessionId: string
  };

export function isGuestOwner(
  owner: PrescriptionOwner
): owner is { guestSessionId: string } {

  return typeof owner !== 'string';
}

export function activeGuestWhere(
  guestSessionId: string,
  now = new Date()
): Prisma.GuestSessionWhereInput {

  return {

    id: guestSessionId,

    revokedAt: null,

    createdAt: {
      lte: now
    },

    expiresAt: {
      gt: now
    },

    lastActivityAt: {
      gt: new Date(
        now.getTime() - IDLE_TIMEOUT_MS
      ),
      lte: now
    },

    consentVersion: CONSENT_VERSION,

    consentAcceptedAt: {
      not: null,
      lte: now
    }
  };
}

export function prescriptionOwnerWhere(
  owner: PrescriptionOwner,
  now = new Date()
): Prisma.PrescriptionWhereInput {

  if (typeof owner === 'string') {

    if (!owner.trim()) {
      throw new Error('INVALID_USER_OWNER');
    }

    return {
      profile: {
        userId: owner
      },
      guestSessionId: null
    };
  }

  if (
    !owner ||
    typeof owner.guestSessionId !== 'string' ||
    !owner.guestSessionId.trim()
  ) {
    throw new Error('INVALID_GUEST_OWNER');
  }

  return {
    profileId: null,

    guestSessionId:
      owner.guestSessionId,

    guestSession: {
      is: activeGuestWhere(
        owner.guestSessionId,
        now
      )
    }
  };
}

export function ownedPrescriptionWhere(
  owner: PrescriptionOwner,
  id: string
): Prisma.PrescriptionWhereInput {

  if (typeof id !== 'string' || !id.trim()) {
    throw new Error('INVALID_PRESCRIPTION_ID');
  }

  return {
    ...prescriptionOwnerWhere(owner),
    id
  };
}
