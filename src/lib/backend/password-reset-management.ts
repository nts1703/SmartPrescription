import { z } from 'zod';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';

import { Prisma } from '@/generated/prisma/client';

import { db } from './db';
import { ApiError } from './http';
import { hashPassword, limit } from './password';

import {
  requestResetSchema,
  completeResetSchema,
  createResetToken,
  hashResetToken,
  resetExpiry,
  resetTokenState
} from './password-reset-policy';

function requireResetDemo() {
  if (
    process.env.NODE_ENV !== 'development' ||
    process.env.SMARTPRESCRIPTION_RESET_TEST_OUTBOX !== '1'
  ) {
    throw new ApiError(
      503,
      'RESET_DELIVERY_UNAVAILABLE',
      'Password reset delivery is unavailable'
    );
  }

  const url = new URL(process.env.DATABASE_URL ?? '');

  if (
    url.hostname !==
    'ep-calm-fog-biuo53dx.c-5.ap-southeast-1.aws.neon.tech'
  ) {
    throw new ApiError(
      503,
      'RESET_TEST_DATABASE_REQUIRED',
      'Reset testing requires the test database'
    );
  }
}

const genericResponse = () => ({
  accepted: true,
  message: 'If the account is eligible, reset instructions will be delivered.'
});

export async function requestPasswordReset(
  input: z.infer<typeof requestResetSchema>
) {
  requireResetDemo();

  limit('reset-request-global', 30, 60000);
  limit(`reset-request:${input.email}`, 3, 900000);

  // Only synthetic test accounts are supported by this delivery adapter.
  if (!input.email.endsWith('@example.invalid')) {
    return genericResponse();
  }

  const user = await db().user.findUnique({
    where: { email: input.email },
    select: {
      id: true,
      isActive: true,
      role: true
    }
  });

  if (!user?.isActive || user.role !== 'USER') {
    return genericResponse();
  }

  const token = createResetToken();
  const tokenHash = hashResetToken(token);
  const now = new Date();
  const expiresAt = resetExpiry(now);

  await db().$transaction(async tx => {

    await tx.passwordResetToken.updateMany({
      where: {
        userId: user.id,
        usedAt: null
      },
      data: {
        usedAt: now
      }
    });

    await tx.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        createdAt: now,
        expiresAt
      }
    });

  }, {
    isolationLevel: 'Serializable'
  });

  // Development-only delivery adapter.
  // Never return or log the raw token.
  const directory = path.join(
    process.cwd(),
    'data',
    'private',
    'reset-test-outbox'
  );

  const filename = path.join(
    directory,
    tokenHash + '.json'
  );

  try {
    await mkdir(directory, {
      recursive: true,
      mode: 0o700
    });

    await writeFile(
      filename,
      JSON.stringify({
        syntheticOnly: true,
        email: input.email,
        token,
        expiresAt: expiresAt.toISOString()
      }),
      {
        encoding: 'utf8',
        flag: 'wx',
        mode: 0o600
      }
    );

  } catch {

    await db().passwordResetToken.updateMany({
      where: {
        tokenHash,
        usedAt: null
      },
      data: {
        usedAt: new Date()
      }
    });

    throw new ApiError(
      503,
      'RESET_DELIVERY_FAILED',
      'Reset delivery failed'
    );
  }

  return genericResponse();
}

function invalidToken(): never {
  throw new ApiError(
    400,
    'INVALID_RESET_TOKEN',
    'Invalid, expired or already used reset token'
  );
}

export async function completePasswordReset(
  input: z.infer<typeof completeResetSchema>
) {
  requireResetDemo();

  limit('reset-complete-global', 30, 60000);

  const tokenHash = hashResetToken(input.token);

  limit(`reset-complete:${tokenHash}`, 5, 900000);

  const initial = await db().passwordResetToken.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          role: true,
          isActive: true
        }
      }
    }
  });

  if (
    !initial ||
    resetTokenState(initial) !== 'ACTIVE' ||
    !initial.user.isActive ||
    initial.user.role !== 'USER' ||
    !initial.user.email.endsWith('@example.invalid')
  ) {
    invalidToken();
  }

  const passwordHash = await hashPassword(input.password);

  try {

    await db().$transaction(async tx => {

      const now = new Date();

      const record = await tx.passwordResetToken.findUnique({
        where: { tokenHash },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              role: true,
              isActive: true
            }
          }
        }
      });

      if (
        !record ||
        resetTokenState(record, now) !== 'ACTIVE' ||
        !record.user.isActive ||
        record.user.role !== 'USER' ||
        !record.user.email.endsWith('@example.invalid')
      ) {
        invalidToken();
      }

      const claimed = await tx.passwordResetToken.updateMany({
        where: {
          id: record.id,
          userId: record.userId,
          usedAt: null,
          expiresAt: { gt: now }
        },
        data: {
          usedAt: now
        }
      });

      if (claimed.count !== 1) {
        invalidToken();
      }

      const changed = await tx.user.updateMany({
        where: {
          id: record.userId,
          isActive: true,
          role: 'USER'
        },
        data: {
          passwordHash
        }
      });

      if (changed.count !== 1) {
        invalidToken();
      }

      await tx.passwordResetToken.updateMany({
        where: {
          userId: record.userId,
          usedAt: null
        },
        data: {
          usedAt: now
        }
      });

    }, {
      isolationLevel: 'Serializable'
    });

  } catch (error) {

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2034'
    ) {
      throw new ApiError(
        409,
        'RESET_CONFLICT',
        'Reset state changed concurrently'
      );
    }

    throw error;
  }

  let outboxCleanupComplete = true;

  try {
    await unlink(path.join(
      process.cwd(),
      'data',
      'private',
      'reset-test-outbox',
      tokenHash + '.json'
    ));
  } catch (error) {
    if (
      typeof error !== 'object' ||
      error === null ||
      !('code' in error) ||
      error.code !== 'ENOENT'
    ) {
      outboxCleanupComplete = false;
    }
  }

  return {
    passwordReset: true,
    outboxCleanupComplete
  };
}
