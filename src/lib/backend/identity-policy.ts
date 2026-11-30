import { randomBytes, createHash } from 'node:crypto';
import { z } from 'zod';
import { ApiError, expectedRequestOrigin } from './http';

export const CONSENT_VERSION = 'sp-demo-v1';

export const consentSchema = z.object({
  consentType: z.enum(['TERMS', 'IMAGE_STORAGE']),
  version: z.literal(CONSENT_VERSION),
  accepted: z.boolean()
}).strict();

export const guestConsentSchema = z.object({
  version: z.literal(CONSENT_VERSION),
  accepted: z.literal(true)
}).strict();

export const guestTokenPattern = /^[A-Za-z0-9_-]{43}$/;

export function createGuestToken() {
  return randomBytes(32).toString('base64url');
}

export function hashGuestToken(token: string) {
  if (!guestTokenPattern.test(token)) {
    throw new ApiError(
      401,
      'INVALID_GUEST_TOKEN',
      'Phien khach khong hop le'
    );
  }

  return createHash('sha256')
    .update(token)
    .digest('hex');
}

export function requireMutationOrigin(request: Request) {
  if (
    request.headers.get('origin') !==
    expectedRequestOrigin(request)
  ) {
    throw new ApiError(
      403,
      'ORIGIN_DENIED',
      'Invalid request origin'
    );
  }
}

export function getGuestToken(request: Request) {
  const cookie = request.headers.get('cookie') ?? '';

  const matches = cookie.split(';')
    .map(part => part.trim())
    .filter(part => part.startsWith('sp_guest='));

  if (matches.length !== 1) return null;

  const token = matches[0].slice('sp_guest='.length);

  return guestTokenPattern.test(token)
    ? token
    : null;
}

export function guestCookie(
  token: string | null,
  secure: boolean
) {
  if (token !== null && !guestTokenPattern.test(token)) {
    throw new Error('Invalid guest cookie token');
  }

  const age = token === null ? 0 : 86400;

  return [
    `sp_guest=${token ?? ''}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${age}`,
    ...(secure ? ['Secure'] : [])
  ].join('; ');
}

export function imageKeyValid(value: unknown): value is string {
  return typeof value === 'string' &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.jpg$/.test(value);
}
