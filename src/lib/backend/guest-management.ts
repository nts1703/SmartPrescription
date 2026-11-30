import { db } from './db';
import { ApiError } from './http';
import { limit } from './password';
import { removePrivateImages } from './private-image-cleanup';

import {
  createGuestToken,
  hashGuestToken,
  getGuestToken,
  CONSENT_VERSION
} from './identity-policy';

import {
  guestSessionState,
  hasGuestConsent,
  IDLE_TIMEOUT_MS,
  ABSOLUTE_TIMEOUT_MS,
  type GuestSessionInput
} from './guest-session.mjs';

type GuestRecord = GuestSessionInput & {
  id: string;
  createdAt: Date;
  lastActivityAt: Date;
  expiresAt: Date;
};

export function requireGuestDemo() {
  if (process.env.NODE_ENV !== 'development') {
    throw new ApiError(
      503,
      'GUEST_DEMO_ONLY',
      'Guest mode is available in development only'
    );
  }
}

function publicState(
  session: GuestRecord | null,
  now = new Date()
) {

  const status = guestSessionState(session, now);

  return {
    status,

    expiresAt:
      session?.expiresAt ?? null,

    idleExpiresAt:
      session
        ? new Date(Math.min(
            session.lastActivityAt.getTime() +
              IDLE_TIMEOUT_MS,

            session.expiresAt.getTime()
          ))
        : null,

    requiredConsentVersion: CONSENT_VERSION,

    consentAccepted:
      hasGuestConsent(
        session,
        CONSENT_VERSION,
        now
      )
  };
}

async function findGuest(request: Request) {

  const token = getGuestToken(request);

  if (!token) return null;

  return db().guestSession.findUnique({

    where: {
      tokenHash: hashGuestToken(token)
    }
  });
}

async function touchGuest(
  session: GuestRecord
) {

  const now = new Date();

  if (guestSessionState(session, now) !== 'ACTIVE') {
    return null;
  }

  const updated = await db().guestSession.updateMany({

    where: {
      id: session.id,
      revokedAt: null,

      expiresAt: {
        gt: now
      },

      lastActivityAt: {
        gt: new Date(
          now.getTime() - IDLE_TIMEOUT_MS
        ),
        lte: now
      }
    },

    data: {
      lastActivityAt: now
    }
  });

  if (updated.count !== 1) {
    return null;
  }

  const fresh = await db().guestSession.findUnique({
    where: { id: session.id }
  });

  return guestSessionState(fresh) === 'ACTIVE'
    ? fresh
    : null;
}

export async function getGuestState(
  request: Request
) {

  requireGuestDemo();

  const session = await findGuest(request);

  if (
    session &&
    guestSessionState(session) === 'ACTIVE'
  ) {
    return publicState(await touchGuest(session));
  }

  return publicState(session);
}

export async function startGuestSession(
  request: Request
) {

  requireGuestDemo();

  const existing = await findGuest(request);

  if (
    existing &&
    guestSessionState(existing) === 'ACTIVE'
  ) {

    const session = await touchGuest(existing);

    if (session) {
      return {
        token: null,
        created: false,
        state: publicState(session)
      };
    }
  }

  limit('guest-create-global', 60, 60000);

  const token = createGuestToken();
  const now = new Date();

  const session = await db().guestSession.create({

    data: {
      tokenHash: hashGuestToken(token),

      createdAt: now,
      lastActivityAt: now,

      expiresAt: new Date(
        now.getTime() + ABSOLUTE_TIMEOUT_MS
      )
    }
  });

  return {
    token,
    created: true,
    state: publicState(session)
  };
}

export async function acceptGuestConsent(
  request: Request
) {

  requireGuestDemo();

  const session = await findGuest(request);

  if (
    !session ||
    guestSessionState(session) !== 'ACTIVE'
  ) {
    throw new ApiError(
      401,
      'GUEST_SESSION_EXPIRED',
      'Guest session is invalid or expired'
    );
  }

  const fresh = await touchGuest(session);

  if (!fresh) {
    throw new ApiError(
      401,
      'GUEST_SESSION_EXPIRED',
      'Guest session is invalid or expired'
    );
  }

  const now = new Date();

  const changed = await db().guestSession.updateMany({

    where: {
      id: fresh.id,
      revokedAt: null,

      expiresAt: {
        gt: now
      },

      lastActivityAt: {
        gt: new Date(
          now.getTime() - IDLE_TIMEOUT_MS
        )
      }
    },

    data: {
      consentVersion: CONSENT_VERSION,

      consentAcceptedAt:
        fresh.consentVersion === CONSENT_VERSION &&
        fresh.consentAcceptedAt
          ? fresh.consentAcceptedAt
          : now
    }
  });

  if (changed.count !== 1) {
    throw new ApiError(
      401,
      'GUEST_SESSION_EXPIRED',
      'Guest session expired'
    );
  }

  const updated = await db().guestSession.findUnique({
    where: { id: fresh.id }
  });

  return publicState(updated);
}

export async function requireGuest(
  request: Request
) {

  requireGuestDemo();

  const session = await findGuest(request);

  if (
    !session ||
    guestSessionState(session) !== 'ACTIVE'
  ) {
    throw new ApiError(
      401,
      'GUEST_SESSION_EXPIRED',
      'Guest session expired'
    );
  }

  if (!hasGuestConsent(session, CONSENT_VERSION)) {
    throw new ApiError(
      403,
      'CONSENT_REQUIRED',
      'Guest consent is required'
    );
  }

  const fresh = await touchGuest(session);

  if (!fresh) {
    throw new ApiError(
      401,
      'GUEST_SESSION_EXPIRED',
      'Guest session expired'
    );
  }

  if (!hasGuestConsent(fresh, CONSENT_VERSION)) {
    throw new ApiError(
      403,
      'CONSENT_REQUIRED',
      'Guest consent is required'
    );
  }

  return {
    guestSessionId: fresh.id
  };
}

export async function endGuestSession(
  request: Request
) {

  requireGuestDemo();

  const token = getGuestToken(request);

  if (!token) {
    return {
      ended: true,
      imageCleanup: await removePrivateImages([])
    };
  }

  const keys = await db().$transaction(async tx => {

    const session = await tx.guestSession.findUnique({

      where: {
        tokenHash: hashGuestToken(token)
      },

      select: {
        id: true,

        prescriptions: {
          select: {
            imageKey: true
          }
        }
      }
    });

    if (!session) return [];

    await tx.guestSession.deleteMany({
      where: {
        id: session.id
      }
    });

    return session.prescriptions.map(
      item => item.imageKey
    );

  }, {
    isolationLevel: 'Serializable'
  });

  return {
    ended: true,
    imageCleanup: await removePrivateImages(keys)
  };
}
