import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { ApiError } from './http';
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
let active = 0;
function derive(password: string, salt: Buffer): Promise<Buffer> {
  if (active >= 4) return Promise.reject(new ApiError(429, 'BUSY', 'Thử lại sau'));
  active++;
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, options, (err, key) => { if (err) reject(err); else resolve(key); });
  }).finally(() => { active--; });
}
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `scrypt-v1$${salt.toString('hex')}$${key.toString('hex')}`;
}
export async function verifyPassword(password: string, stored?: string) {
  const match = /^scrypt-v1\$([0-9a-f]{32})\$([0-9a-f]{128})$/.exec(stored ?? '');
  const salt = Buffer.from(match?.[1] ?? '00000000000000000000000000000000', 'hex');
  const expected = Buffer.from(match?.[2] ?? '0'.repeat(128), 'hex');
  const actual = await derive(password, salt);
  return timingSafeEqual(actual, expected) && !!match;
}
// Development-only per-process throttling, not a distributed production limiter.
const attempts = new Map<string, { count: number; until: number }>();
export function limit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  if (attempts.size >= 2000) for (const [k, v] of attempts) if (v.until <= now) attempts.delete(k);
  let item = attempts.get(key);
  if (!item || item.until <= now) {
    if (!item && attempts.size >= 2000) throw new ApiError(429, 'RATE_LIMIT', 'Thử lại sau');
    item = { count: 0, until: now + windowMs }; attempts.set(key, item);
  }
if (++item.count > max) {
  const retryAfterSeconds = Math.max(
    1,
    Math.ceil((item.until - now) / 1000)
  );

  throw new ApiError(
    429,
    'RATE_LIMIT',
    `Bạn đã vượt quá giới hạn yêu cầu. Vui lòng thử lại sau khoảng ${retryAfterSeconds} giây.`
  );
}
}
