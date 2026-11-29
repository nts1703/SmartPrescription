import { requireUser } from '@/lib/backend/auth';
import { endpoint, ok } from '@/lib/backend/http';
export const runtime = 'nodejs';
export async function GET() { return endpoint(async () => { const { isActive: _, ...user } = await requireUser(); return ok(user); }); }
