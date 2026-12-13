// Development reset outbox only. No production or real-email delivery.
// These are approved team TEST endpoints, never the parent or production branch.
const TEAM_TEST_HOSTS = new Set([
  'ep-shy-credit-biu2oaej.c-5.ap-southeast-1.aws.neon.tech',
  'ep-divine-darkness-bimzkfaq.c-5.ap-southeast-1.aws.neon.tech',
  'ep-hidden-smoke-biyxbvgh.c-5.ap-southeast-1.aws.neon.tech'
]);

export function resetTestGate(env: Readonly<Record<string, string | undefined>>):
  'OK' | 'RESET_DELIVERY_UNAVAILABLE' | 'RESET_TEST_DATABASE_REQUIRED' {
  if (env.NODE_ENV !== 'development' || env.SMARTPRESCRIPTION_RESET_TEST_OUTBOX !== '1') {
    return 'RESET_DELIVERY_UNAVAILABLE';
  }
  const expected = env.SMARTPRESCRIPTION_RESET_TEST_DB_HOST;
  if (!expected || !TEAM_TEST_HOSTS.has(expected)) return 'RESET_TEST_DATABASE_REQUIRED';
  try {
    const url = new URL(env.DATABASE_URL ?? '');
    if (!['postgresql:', 'postgres:'].includes(url.protocol) ||
        url.hostname !== expected || url.pathname !== '/neondb' ||
        (url.port !== '' && url.port !== '5432') || !url.username || !url.password) {
      return 'RESET_TEST_DATABASE_REQUIRED';
    }
    // Do not allow connection-string query parameters to override the target.
    const allowed = new Set(['sslmode', 'channel_binding', 'sslrootcert']);
    const seen = new Set<string>();
    for (const [key] of url.searchParams) {
      if (!allowed.has(key) || seen.has(key)) return 'RESET_TEST_DATABASE_REQUIRED';
      seen.add(key);
    }
  } catch {
    return 'RESET_TEST_DATABASE_REQUIRED';
  }
  return 'OK';
}
