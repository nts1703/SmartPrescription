import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@/generated/prisma/client';

// Lazy initialization: importing a route during Next.js build needs no DB secret.
const shared = globalThis as typeof globalThis & { smartPrescriptionBackendPrisma?: PrismaClient };
export function db(): PrismaClient {
  if (shared.smartPrescriptionBackendPrisma) return shared.smartPrescriptionBackendPrisma;
  const value = process.env.DATABASE_URL;
  if (!value) throw new Error('DATABASE_URL is not configured');
  const url = new URL(value);
  if (url.hostname.endsWith('.neon.tech')) url.searchParams.set('sslmode', 'verify-full');
  const client = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.toString(), max: 5 }) });
  shared.smartPrescriptionBackendPrisma = client;
  return client;
}
