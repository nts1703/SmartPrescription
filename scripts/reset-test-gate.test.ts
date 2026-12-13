import test from 'node:test';
import assert from 'node:assert/strict';
import { resetTestGate } from '../src/lib/backend/reset-test-gate';
const host = 'ep-shy-credit-biu2oaej.c-5.ap-southeast-1.aws.neon.tech';
const base = { NODE_ENV: 'development', SMARTPRESCRIPTION_RESET_TEST_OUTBOX: '1',
  SMARTPRESCRIPTION_RESET_TEST_DB_HOST: host,
  DATABASE_URL: `postgresql://synthetic:fake@${host}/neondb?sslmode=verify-full` };
test('allow explicitly configured team test target', () => assert.equal(resetTestGate(base), 'OK'));
for (const [name, change, result] of [
  ['production blocked', {NODE_ENV:'production'}, 'RESET_DELIVERY_UNAVAILABLE'],
  ['flag absent', {SMARTPRESCRIPTION_RESET_TEST_OUTBOX:undefined}, 'RESET_DELIVERY_UNAVAILABLE'],
  ['host absent', {SMARTPRESCRIPTION_RESET_TEST_DB_HOST:undefined}, 'RESET_TEST_DATABASE_REQUIRED'],
  ['wrong host', {DATABASE_URL:'postgresql://u:p@other.neon.tech/neondb'}, 'RESET_TEST_DATABASE_REQUIRED'],
  ['unapproved host even if matching', {SMARTPRESCRIPTION_RESET_TEST_DB_HOST:'other.neon.tech',DATABASE_URL:'postgresql://u:p@other.neon.tech/neondb'}, 'RESET_TEST_DATABASE_REQUIRED'],
  ['bad URL', {DATABASE_URL:'invalid'}, 'RESET_TEST_DATABASE_REQUIRED'],
  ['wrong database', {DATABASE_URL:`postgresql://u:p@${host}/other`}, 'RESET_TEST_DATABASE_REQUIRED'],
  ['wrong scheme', {DATABASE_URL:`https://u:p@${host}/neondb`}, 'RESET_TEST_DATABASE_REQUIRED'],
  ['wrong port', {DATABASE_URL:`postgresql://u:p@${host}:1234/neondb`}, 'RESET_TEST_DATABASE_REQUIRED'],
  ['query host override', {DATABASE_URL:`postgresql://u:p@${host}/neondb?host=other.neon.tech`}, 'RESET_TEST_DATABASE_REQUIRED'],
  ['query database override', {DATABASE_URL:`postgresql://u:p@${host}/neondb?dbname=other`}, 'RESET_TEST_DATABASE_REQUIRED'],
  ['duplicate query parameter', {DATABASE_URL:`postgresql://u:p@${host}/neondb?sslmode=require&sslmode=disable`}, 'RESET_TEST_DATABASE_REQUIRED'],
  ['no credentials', {DATABASE_URL:`postgresql://${host}/neondb`}, 'RESET_TEST_DATABASE_REQUIRED']
] as const) {
  test(name, () => assert.equal(resetTestGate({...base,...change}), result));
}
