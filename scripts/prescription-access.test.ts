import test from 'node:test';
import assert from 'node:assert/strict';

import {
  isGuestOwner,
  activeGuestWhere,
  prescriptionOwnerWhere,
  ownedPrescriptionWhere
} from '../src/lib/backend/prescription-access';

import {
  CONSENT_VERSION
} from '../src/lib/backend/identity-policy';

const now = new Date(
  '2026-01-01T01:00:00.000Z'
);

const guest = {
  guestSessionId: 'guest-test-a'
};

const guestFilter = prescriptionOwnerWhere(
  guest,
  now
);

const conditions = activeGuestWhere(
  guest.guestSessionId,
  now
);

const cases: Array<[
  string,
  () => unknown,
  unknown
]> = [

  [
    'Identify registered user',
    () => isGuestOwner('user-a'),
    false
  ],

  [
    'Identify guest owner',
    () => isGuestOwner(guest),
    true
  ],

  [
    'User ownership filter',
    () => prescriptionOwnerWhere('user-a'),
    {
      profile: {
        userId: 'user-a'
      },
      guestSessionId: null
    }
  ],

  [
    'Guest session identity filter',
    () => guestFilter.guestSessionId,
    'guest-test-a'
  ],

  [
    'Guest cannot access profile prescriptions',
    () => guestFilter.profileId,
    null
  ],

  [
    'Guest filter includes session relation',
    () => Boolean(guestFilter.guestSession),
    true
  ],

  [
    'Guest session identity is required',
    () => conditions.id,
    'guest-test-a'
  ],

  [
    'Revoked session excluded',
    () => conditions.revokedAt,
    null
  ],

  [
    'Absolute expiration enforced',
    () => conditions.expiresAt,
    { gt: now }
  ],

  [
    'Future creation excluded',
    () => conditions.createdAt,
    { lte: now }
  ],

  [
    'Thirty minute inactivity enforced',
    () => conditions.lastActivityAt,
    {
      gt: new Date(
        now.getTime() - 1800000
      ),
      lte: now
    }
  ],

  [
    'Current consent version enforced',
    () => conditions.consentVersion,
    CONSENT_VERSION
  ],

  [
    'Consent acceptance time required',
    () => conditions.consentAcceptedAt,
    {
      not: null,
      lte: now
    }
  ],

  [
    'Specific user prescription identity',
    () => ownedPrescriptionWhere(
      'user-a',
      'rx-a'
    ).id,
    'rx-a'
  ],

  [
    'Specific guest prescription identity',
    () => ownedPrescriptionWhere(
      guest,
      'rx-a'
    ).id,
    'rx-a'
  ],

  [
    'Different guests remain isolated',
    () => prescriptionOwnerWhere({
      guestSessionId:'guest-test-b'
    },now).guestSessionId,
    'guest-test-b'
  ]
];

cases.forEach(([name,fn,expected],index) => {

  test(
    `UT-ACCESS-${String(index+1).padStart(3,'0')} | ${name}`,
    () => assert.deepEqual(
      fn(),
      expected
    )
  );
});

test('UT-ACCESS-017 | Reject empty user owner', () => {

  assert.throws(() =>
    prescriptionOwnerWhere('')
  );
});

test('UT-ACCESS-018 | Reject empty guest owner', () => {

  assert.throws(() =>
    prescriptionOwnerWhere({
      guestSessionId:''
    })
  );
});

test('UT-ACCESS-019 | Reject whitespace guest owner', () => {

  assert.throws(() =>
    prescriptionOwnerWhere({
      guestSessionId:' '
    })
  );
});

test('UT-ACCESS-020 | Reject empty prescription ID', () => {

  assert.throws(() =>
    ownedPrescriptionWhere(
      guest,
      ''
    )
  );
});
