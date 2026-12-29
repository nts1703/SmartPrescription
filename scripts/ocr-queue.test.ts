import test from 'node:test';
import assert from 'node:assert/strict';
import { OcrQueue } from '../src/lib/backend/ocr-queue';
const signal = () => new AbortController().signal;
test('FIFO and full queue', async()=>{
  const q=new OcrQueue();
  const first=await q.acquire(signal());
  const second=q.acquire(signal()), third=q.acquire(signal());
  assert.equal(await q.acquire(signal()),null);
  first!();
  assert.equal(await Promise.race([second.then(()=>2),third.then(()=>3)]),2);
  (await second)!();
  (await third)!();
});
test('Cancelled waiter frees capacity',async()=>{
  const q=new OcrQueue(1);
  const release=await q.acquire(signal());
  const c=new AbortController();
  const waiter=q.acquire(c.signal);
  c.abort();
  assert.equal(await waiter,null);
  assert.equal(await q.acquire(c.signal),null);
  const next=q.acquire(signal());
  release!();
  (await next)!();
});
test('Timeout does not unlock active job',async()=>{
  const q=new OcrQueue(1,10);
  const release=await q.acquire(signal());
  assert.equal(await q.acquire(signal()),null);
  assert.equal(await q.acquire(signal()),null);
  release!();
  (await q.acquire(signal()))!();
});
test('Duplicate release cannot unlock another job',async()=>{
  const q=new OcrQueue(0);
  const first=await q.acquire(signal());
  first!();
  const next=await q.acquire(signal());
  first!();
  assert.equal(await q.acquire(signal()),null);
  next!();
});
