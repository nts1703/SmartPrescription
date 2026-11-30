import { z } from 'zod';
import { unlink } from 'node:fs/promises';
import path from 'node:path';

import { Prisma } from '@/generated/prisma/client';

import { db } from './db';
import { ApiError } from './http';
import { limit, verifyPassword } from './password';
import { removePrivateImages } from './private-image-cleanup';

import {
  deleteAccountSchema,
  canDeleteOwnAccount,
  resetHashValid
} from './account-policy';

async function removeResetOutbox(
  hashes: string[]
) {

  let removed = 0;
  let alreadyAbsent = 0;
  let failed = 0;

  const root = path.join(
    process.cwd(),
    'data',
    'private',
    'reset-test-outbox'
  );

  for (const hash of new Set(hashes)) {

    if (!resetHashValid(hash)) {
      failed++;
      continue;
    }

    try {

      await unlink(
        path.join(root, hash + '.json')
      );

      removed++;

    } catch (error) {

      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'ENOENT'
      ) {
        alreadyAbsent++;
      } else {
        failed++;
      }
    }
  }

  return {
    removed,
    alreadyAbsent,
    failed,
    cleanupComplete: failed === 0
  };
}

export async function deleteOwnAccount(
  userId: string,
  input: z.infer<typeof deleteAccountSchema>
) {

  limit(`delete-account:${userId}`, 5, 900000);

  const initial = await db().user.findUnique({

    where: { id: userId },

    select: {
      id: true,
      passwordHash: true,
      role: true,
      isActive: true
    }
  });

  if (
    !initial ||
    !canDeleteOwnAccount(
      userId,
      initial.id,
      initial.role,
      initial.isActive
    )
  ) {

    throw new ApiError(
      403,
      'ACCOUNT_DELETE_FORBIDDEN',
      'Account deletion is not allowed'
    );
  }

  if (!await verifyPassword(
    input.password,
    initial.passwordHash
  )) {

    throw new ApiError(
      403,
      'INVALID_PASSWORD',
      'Invalid password'
    );
  }

  const cleanup = await db().$transaction(async tx => {

    const current = await tx.user.findUnique({

      where: { id: userId },

      select: {
        id: true,
        passwordHash: true,
        role: true,
        isActive: true
      }
    });

    if (
      !current ||
      !canDeleteOwnAccount(
        userId,
        current.id,
        current.role,
        current.isActive
      ) ||
      current.passwordHash !== initial.passwordHash
    ) {

      throw new ApiError(
        409,
        'ACCOUNT_CHANGED',
        'Account state changed'
      );
    }

    const prescriptions = await tx.prescription.findMany({

      where: {
        profile: { userId }
      },

      select: {
        imageKey: true
      }
    });

    const tokens = await tx.passwordResetToken.findMany({

      where: { userId },

      select: {
        tokenHash: true
      }
    });

    // Remove personal feedback rather than leave
    // its original content attached to a deleted user.

    await tx.feedback.deleteMany({
      where: { userId }
    });

    // Preserve system audit events while removing
    // the account's direct actor association.

    await tx.auditLog.updateMany({
      where: { actorId: userId },
      data: { actorId: null }
    });

    const deleted = await tx.user.deleteMany({

      where: {
        id: userId,
        role: 'USER',
        isActive: true,
        passwordHash: initial.passwordHash
      }
    });

    if (deleted.count !== 1) {

      throw new ApiError(
        409,
        'ACCOUNT_CHANGED',
        'Account state changed'
      );
    }

    return {

      imageKeys: prescriptions.map(
        p => p.imageKey
      ),

      resetHashes: tokens.map(
        t => t.tokenHash
      )
    };

  }, {
    isolationLevel: 'Serializable'

  }).catch(error => {

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      ['P2003','P2034'].includes(error.code)
    ) {

      throw new ApiError(
        409,
        'ACCOUNT_DELETE_CONFLICT',
        'Account deletion conflicts with existing records'
      );
    }

    throw error;
  });

  const imageCleanup = await removePrivateImages(
    cleanup.imageKeys
  );

  const resetCleanup = await removeResetOutbox(
    cleanup.resetHashes
  );

  return {
    deleted: true,
    imageCleanup,
    resetCleanup,
    cleanupComplete:
      imageCleanup.cleanupComplete &&
      resetCleanup.cleanupComplete
  };
}
