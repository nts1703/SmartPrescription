import test from 'node:test';
import assert from 'node:assert/strict';

import {
  guestSessionState,
  hasGuestConsent,
  IDLE_TIMEOUT_MS,
  ABSOLUTE_TIMEOUT_MS
} from '../src/lib/backend/guest-session.mjs';

const start=1700000000000;

const session=(extra={})=>({
  createdAt:start,
  lastActivityAt:start,
  expiresAt:start+ABSOLUTE_TIMEOUT_MS,
  revokedAt:null,
  consentVersion:null,
  consentAcceptedAt:null,
  ...extra
});

test('UT-GUEST-001 | Active session',()=>{
  assert.equal(
    guestSessionState(session(),start+1000),
    'ACTIVE'
  );
});

test('UT-GUEST-002 | Missing session',()=>{
  assert.equal(
    guestSessionState(null,start),
    'NOT_FOUND'
  );
});

test('UT-GUEST-003 | Idle timeout boundary',()=>{
  assert.equal(
    guestSessionState(
      session(),start+IDLE_TIMEOUT_MS
    ),
    'EXPIRED_IDLE'
  );
});

test('UT-GUEST-004 | Before idle timeout',()=>{
  assert.equal(
    guestSessionState(
      session(),start+IDLE_TIMEOUT_MS-1
    ),
    'ACTIVE'
  );
});

test('UT-GUEST-005 | Absolute timeout',()=>{
  const now=start+ABSOLUTE_TIMEOUT_MS;

  assert.equal(
    guestSessionState(
      session({lastActivityAt:now-1000}),
      now
    ),
    'EXPIRED_ABSOLUTE'
  );
});

test('UT-GUEST-006 | Revoked session',()=>{
  assert.equal(
    guestSessionState(
      session({revokedAt:start}),
      start+1000
    ),
    'REVOKED'
  );
});

test('UT-GUEST-007 | Invalid timestamp',()=>{
  assert.equal(
    guestSessionState(
      session({createdAt:'invalid'}),
      start
    ),
    'INVALID'
  );
});

test('UT-GUEST-008 | Invalid activity time',()=>{
  assert.equal(
    guestSessionState(
      session({lastActivityAt:start-1000}),
      start
    ),
    'INVALID'
  );
});

test('UT-GUEST-009 | Lifetime above 24 hours',()=>{
  assert.equal(
    guestSessionState(
      session({
        expiresAt:start+ABSOLUTE_TIMEOUT_MS+1
      }),
      start
    ),
    'INVALID'
  );
});

test('UT-GUEST-010 | Matching consent version',()=>{
  assert.equal(
    hasGuestConsent(
      session({
        consentVersion:'test-v1',
        consentAcceptedAt:start
      }),
      'test-v1',
      start+1000
    ),
    true
  );
});

test('UT-GUEST-011 | Missing consent',()=>{
  assert.equal(
    hasGuestConsent(session(),'test-v1',start),
    false
  );
});

test('UT-GUEST-012 | Outdated consent',()=>{
  assert.equal(
    hasGuestConsent(
      session({
        consentVersion:'test-v1',
        consentAcceptedAt:start
      }),
      'test-v2',
      start
    ),
    false
  );
});

test('UT-GUEST-013 | Future consent date',()=>{
  assert.equal(
    hasGuestConsent(
      session({
        consentVersion:'test-v1',
        consentAcceptedAt:start+10000
      }),
      'test-v1',
      start
    ),
    false
  );
});

test('UT-GUEST-014 | Expired consent session',()=>{
  assert.equal(
    hasGuestConsent(
      session({
        consentVersion:'test-v1',
        consentAcceptedAt:start
      }),
      'test-v1',
      start+IDLE_TIMEOUT_MS
    ),
    false
  );
});

test('UT-GUEST-015 | Recent activity extends idle window',()=>{
  assert.equal(
    guestSessionState(
      session({
        lastActivityAt:start+IDLE_TIMEOUT_MS-1000
      }),
      start+IDLE_TIMEOUT_MS+1000
    ),
    'ACTIVE'
  );
});

test('UT-GUEST-016 | Future activity rejected',()=>{
  assert.equal(
    guestSessionState(
      session({lastActivityAt:start+1000}),
      start
    ),
    'INVALID'
  );
});
