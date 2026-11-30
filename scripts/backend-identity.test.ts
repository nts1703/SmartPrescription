import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createGuestToken,
  hashGuestToken,
  guestTokenPattern,
  getGuestToken,
  guestCookie,
  consentSchema,
  guestConsentSchema,
  requireMutationOrigin,
  imageKeyValid,
  CONSENT_VERSION
} from '../src/lib/backend/identity-policy';

const token = createGuestToken();

function request(cookie?: string) {
  return new Request(
    'http://127.0.0.1:3121/api/guest/session',
    cookie
      ? { headers: { cookie } }
      : undefined
  );
}

const cases: Array<[
  string,
  () => unknown,
  unknown
]> = [

  [
    'Guest token format',
    () => guestTokenPattern.test(token),
    true
  ],

  [
    'Guest tokens differ',
    () => createGuestToken() !== createGuestToken(),
    true
  ],

  [
    'Hash length',
    () => hashGuestToken(token).length,
    64
  ],

  [
    'Hash deterministic',
    () => hashGuestToken(token) === hashGuestToken(token),
    true
  ],

  [
    'Hash hides raw token',
    () => hashGuestToken(token) !== token,
    true
  ],

  [
    'Parse valid cookie',
    () => getGuestToken(request(`sp_guest=${token}`)),
    token
  ],

  [
    'Missing cookie',
    () => getGuestToken(request()),
    null
  ],

  [
    'Reject malformed token',
    () => getGuestToken(request('sp_guest=invalid')),
    null
  ],

  [
    'Reject duplicate cookie',
    () => getGuestToken(
      request(`sp_guest=${token}; sp_guest=${token}`)
    ),
    null
  ],

  [
    'Ignore unrelated cookie',
    () => getGuestToken(request('other=value')),
    null
  ],

  [
    'HttpOnly cookie',
    () => guestCookie(token, false).includes('HttpOnly'),
    true
  ],

  [
    'SameSite Strict',
    () => guestCookie(token, false).includes('SameSite=Strict'),
    true
  ],

  [
    'Secure HTTPS cookie',
    () => guestCookie(token, true).includes('Secure'),
    true
  ],

  [
    'Clear cookie',
    () => guestCookie(null, false).includes('Max-Age=0'),
    true
  ],

  [
    'Accept current terms version',
    () => consentSchema.safeParse({
      consentType:'TERMS',
      version:CONSENT_VERSION,
      accepted:true
    }).success,
    true
  ],

  [
    'Accept withdrawal',
    () => consentSchema.safeParse({
      consentType:'IMAGE_STORAGE',
      version:CONSENT_VERSION,
      accepted:false
    }).success,
    true
  ],

  [
    'Reject old consent version',
    () => consentSchema.safeParse({
      consentType:'TERMS',
      version:'obsolete',
      accepted:true
    }).success,
    false
  ],

  [
    'Reject unknown consent type',
    () => consentSchema.safeParse({
      consentType:'INVALID',
      version:CONSENT_VERSION,
      accepted:true
    }).success,
    false
  ],

  [
    'Reject extra consent fields',
    () => consentSchema.safeParse({
      consentType:'TERMS',
      version:CONSENT_VERSION,
      accepted:true,
      userId:'other-user'
    }).success,
    false
  ],

  [
    'Guest consent requires explicit acceptance',
    () => guestConsentSchema.safeParse({
      version:CONSENT_VERSION,
      accepted:false
    }).success,
    false
  ],

  [
    'Guest consent current version',
    () => guestConsentSchema.safeParse({
      version:CONSENT_VERSION,
      accepted:true
    }).success,
    true
  ],

  [
    'Reject traversal image key',
    () => imageKeyValid('../../private.jpg'),
    false
  ],

  [
    'Reject absolute image path',
    () => imageKeyValid('C:/private.jpg'),
    false
  ],

  [
    'Accept UUID image key',
    () => imageKeyValid(
      '12345678-1234-1234-1234-123456789abc.jpg'
    ),
    true
  ]
];

cases.forEach(([name, fn, expected], index) => {

  test(
    `UT-ID-${String(index+1).padStart(3,'0')} | ${name}`,
    () => assert.equal(fn(), expected)
  );
});

test('UT-ID-025 | Invalid token cannot be hashed', () => {
  assert.throws(
    () => hashGuestToken('invalid')
  );
});

test('UT-ID-026 | Invalid cookie cannot be created', () => {
  assert.throws(
    () => guestCookie('invalid', false)
  );
});

test('UT-ID-027 | Correct origin accepted', () => {

  const old = process.env.AUTH_URL;

  try {
    process.env.AUTH_URL = 'http://127.0.0.1:3121';

    assert.doesNotThrow(() =>
      requireMutationOrigin(new Request(
        'http://127.0.0.1:3121',
        {
          headers: {
            origin: 'http://127.0.0.1:3121'
          }
        }
      ))
    );

  } finally {

    if (old === undefined) delete process.env.AUTH_URL;
    else process.env.AUTH_URL = old;
  }
});

test('UT-ID-028 | Cross origin rejected', () => {

  const old = process.env.AUTH_URL;

  try {
    process.env.AUTH_URL = 'http://127.0.0.1:3121';

    assert.throws(() =>
      requireMutationOrigin(new Request(
        'http://127.0.0.1:3121',
        {
          headers: {
            origin:'https://invalid.example'
          }
        }
      ))
    );

  } finally {

    if (old === undefined) delete process.env.AUTH_URL;
    else process.env.AUTH_URL = old;
  }
});

test('UT-ID-029 | Missing origin rejected', () => {

  assert.throws(() =>
    requireMutationOrigin(
      request()
    )
  );
});
