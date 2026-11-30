import test from 'node:test';
import assert from 'node:assert/strict';

import {
  deleteAccountSchema,
  canDeleteOwnAccount,
  resetHashValid
} from '../src/lib/backend/account-policy';

const cases: Array<[
  string,
  () => unknown,
  unknown
]> = [

  [
    'Allow own active user account',
    () => canDeleteOwnAccount(
      'user1','user1','USER',true
    ),
    true
  ],

  [
    'Reject another user account',
    () => canDeleteOwnAccount(
      'user1','user2','USER',true
    ),
    false
  ],

  [
    'Reject admin account deletion',
    () => canDeleteOwnAccount(
      'admin1','admin1','ADMIN',true
    ),
    false
  ],

  [
    'Reject inactive user',
    () => canDeleteOwnAccount(
      'user1','user1','USER',false
    ),
    false
  ],

  [
    'Reject empty user identity',
    () => canDeleteOwnAccount(
      '','','USER',true
    ),
    false
  ],

  [
    'Reject missing user identity',
    () => canDeleteOwnAccount(
      null,null,'USER',true
    ),
    false
  ],

  [
    'Reject unknown role',
    () => canDeleteOwnAccount(
      'user1','user1','UNKNOWN',true
    ),
    false
  ],

  [
    'Reject non-boolean activity flag',
    () => canDeleteOwnAccount(
      'user1','user1','USER','true'
    ),
    false
  ],

  [
    'Accept explicit account deletion',
    () => deleteAccountSchema.safeParse({
      password:'synthetic-password',
      confirm:true
    }).success,
    true
  ],

  [
    'Reject missing confirmation',
    () => deleteAccountSchema.safeParse({
      password:'synthetic-password'
    }).success,
    false
  ],

  [
    'Reject false confirmation',
    () => deleteAccountSchema.safeParse({
      password:'synthetic-password',
      confirm:false
    }).success,
    false
  ],

  [
    'Reject empty password',
    () => deleteAccountSchema.safeParse({
      password:'',
      confirm:true
    }).success,
    false
  ],

  [
    'Reject oversized password',
    () => deleteAccountSchema.safeParse({
      password:'a'.repeat(129),
      confirm:true
    }).success,
    false
  ],

  [
    'Reject external target ID',
    () => deleteAccountSchema.safeParse({
      password:'synthetic-password',
      confirm:true,
      userId:'another-user'
    }).success,
    false
  ],

  [
    'Accept valid reset hash',
    () => resetHashValid('a'.repeat(64)),
    true
  ],

  [
    'Reject short reset hash',
    () => resetHashValid('a'.repeat(63)),
    false
  ],

  [
    'Reject non-hexadecimal hash',
    () => resetHashValid('g'.repeat(64)),
    false
  ],

  [
    'Reject directory traversal',
    () => resetHashValid('../../secret'),
    false
  ],

  [
    'Reject absolute path',
    () => resetHashValid('C:/secret.json'),
    false
  ],

  [
    'Reject null hash',
    () => resetHashValid(null),
    false
  ]
];

cases.forEach(([name,fn,expected],index) => {

  test(
    `UT-ACCOUNT-${String(index+1).padStart(3,'0')} | ${name}`,
    () => assert.equal(fn(),expected)
  );
});
