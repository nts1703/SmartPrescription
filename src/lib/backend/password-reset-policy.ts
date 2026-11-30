import {
  randomBytes,
  createHash
} from 'node:crypto';

import { z } from 'zod';

export const RESET_TTL_MS = 15 * 60 * 1000;

export const resetTokenPattern =
  /^[A-Za-z0-9_-]{43}$/;

export const requestResetSchema = z.object({
  email: z.string()
    .trim()
    .toLowerCase()
    .email()
    .max(254)
}).strict();

export const completeResetSchema = z.object({
  token: z.string().regex(resetTokenPattern),
  password: z.string().min(12).max(128)
}).strict();

export function createResetToken() {
  return randomBytes(32).toString('base64url');
}

export function hashResetToken(token: string) {

  if (!resetTokenPattern.test(token)) {
    throw new Error('INVALID_RESET_TOKEN');
  }

  return createHash('sha256')
    .update(token)
    .digest('hex');
}

export function resetExpiry(
  now = new Date()
) {

  if (!Number.isFinite(now.getTime())) {
    throw new Error('INVALID_TIMESTAMP');
  }

  const expiry = new Date(
    now.getTime() + RESET_TTL_MS
  );

  if (!Number.isFinite(expiry.getTime())) {
    throw new Error('INVALID_TIMESTAMP');
  }

  return expiry;
}

export type ResetRecord = {
  createdAt: Date;
  expiresAt: Date;
  usedAt: Date | null;
};

export function resetTokenState(
  record: ResetRecord | null,
  now = new Date()
) {

  if (!record) return 'NOT_FOUND';

  const current = now.getTime();
  const created = record.createdAt.getTime();
  const expires = record.expiresAt.getTime();

  if (
    ![current, created, expires]
      .every(Number.isFinite) ||
    created > current ||
    expires <= created ||
    expires - created > RESET_TTL_MS
  ) {
    return 'INVALID';
  }

  if (record.usedAt !== null) {
    return 'USED';
  }

  if (current >= expires) {
    return 'EXPIRED';
  }

  return 'ACTIVE';
}
