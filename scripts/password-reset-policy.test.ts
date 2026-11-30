import test from 'node:test';
import assert from 'node:assert/strict';

import {
  RESET_TTL_MS,
  resetTokenPattern,
  createResetToken,
  hashResetToken,
  resetExpiry,
  resetTokenState,
  requestResetSchema,
  completeResetSchema
} from '../src/lib/backend/password-reset-policy';

const now = new Date(
  '2026-01-01T00:00:00.000Z'
);

const token = createResetToken();

const record = {
  createdAt: now,
  expiresAt: resetExpiry(now),
  usedAt: null
};

const validPassword = 'Synthetic-test-password-123';

const cases: Array<[
  string,
  () => unknown,
  unknown
]> = [

  [
    'Token format',
    () => resetTokenPattern.test(token),
    true
  ],

  [
    'Token randomness',
    () => createResetToken() !== createResetToken(),
    true
  ],

  [
    'SHA256 hash length',
    () => hashResetToken(token).length,
    64
  ],

  [
    'Deterministic hash',
    () => hashResetToken(token) === hashResetToken(token),
    true
  ],

  [
    'Raw token not stored as hash',
    () => hashResetToken(token) !== token,
    true
  ],

  [
    'Expiry is exactly 15 minutes',
    () => resetExpiry(now).getTime() - now.getTime(),
    900000
  ],

  [
    'Active token',
    () => resetTokenState(record, now),
    'ACTIVE'
  ],

  [
    'Missing token',
    () => resetTokenState(null, now),
    'NOT_FOUND'
  ],

  [
    'Used token',
    () => resetTokenState({
      ...record,
      usedAt: now
    }, now),
    'USED'
  ],

  [
    'Exact expiry boundary',
    () => resetTokenState(
      record,
      new Date(now.getTime() + RESET_TTL_MS)
    ),
    'EXPIRED'
  ],

  [
    'Before expiry',
    () => resetTokenState(
      record,
      new Date(now.getTime() + RESET_TTL_MS - 1)
    ),
    'ACTIVE'
  ],

  [
    'Invalid lifetime',
    () => resetTokenState({
      ...record,
      expiresAt: new Date(
        now.getTime() + RESET_TTL_MS + 1
      )
    }, now),
    'INVALID'
  ],

  [
    'Invalid expiry order',
    () => resetTokenState({
      ...record,
      expiresAt: now
    }, now),
    'INVALID'
  ],

  [
    'Future creation rejected',
    () => resetTokenState(
      record,
      new Date(now.getTime() - 1)
    ),
    'INVALID'
  ],

  [
    'Email normalization',
    () => requestResetSchema.parse({
      email:' TEST@EXAMPLE.INVALID '
    }).email,
    'test@example.invalid'
  ],

  [
    'Reject invalid email',
    () => requestResetSchema.safeParse({
      email:'invalid'
    }).success,
    false
  ],

  [
    'Accept valid reset request',
    () => completeResetSchema.safeParse({
      token,
      password:validPassword
    }).success,
    true
  ],

  [
    'Reject short password',
    () => completeResetSchema.safeParse({
      token,
      password:'short'
    }).success,
    false
  ],

  [
    'Reject extra user identity',
    () => completeResetSchema.safeParse({
      token,
      password:validPassword,
      userId:'another-user'
    }).success,
    false
  ]
];

cases.forEach(([name,fn,expected],index) => {

  test(
    `UT-RESET-${String(index+1).padStart(3,'0')} | ${name}`,
    () => assert.equal(fn(),expected)
  );
});

test('UT-RESET-020 | Reject malformed reset token', () => {

  assert.throws(() =>
    hashResetToken('invalid')
  );
});
