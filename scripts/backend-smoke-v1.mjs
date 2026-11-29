import assert from 'node:assert/strict';
const base = process.argv[2] || 'http://127.0.0.1:3107';
async function request(path, status, options) {
  const res = await fetch(base + path, { ...options, signal: AbortSignal.timeout(30000) });
  let body; try { body = await res.json(); } catch { throw new Error(`${path}: expected JSON, got HTTP ${res.status}`); }
  assert.equal(res.status, status, `${path}: HTTP ${res.status} ${body?.error?.code ?? ''}`);
  console.log(`PASS ${options?.method ?? 'GET'} ${path}: ${status}`);
  return body;
}
await request('/api/health', 200);
const list = await request('/api/drugs?limit=3', 200);
assert.equal(list.ok, true); assert.ok(list.data.pagination.total > 0 && list.data.pagination.total <= 55030); assert.ok(list.data.items.length === 3);
assert.equal(list.data.catalog.status, 'DRAFT'); assert.equal(list.data.catalog.demo, true);
const search = await request('/api/drugs?q=paracetamol&limit=3', 200);
assert.ok(search.data.items.length > 0);
const id = encodeURIComponent(search.data.items[0].id);
await request(`/api/drugs/${id}`, 200);
const related = await request(`/api/drugs/${id}/related`, 200);
assert.equal(related.data.status, 'INSUFFICIENT_VERIFIED_DATA');
assert.equal(related.data.items.length, 0);
await request('/api/drugs/not-a-real-id', 404);
await request('/api/drugs?limit=1000', 400);
await request('/api/me', 401);
await request('/api/admin/statistics', 401);
await request('/api/auth/register', 400, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
await request('/api/auth/session', 200);
console.log('BACKEND SMOKE TEST PASSED (read-only, no account created).');
