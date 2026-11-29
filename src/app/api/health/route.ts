import { db } from '@/lib/backend/db';
import { ok, endpoint, ApiError } from '@/lib/backend/http';
export const runtime = 'nodejs';
export async function GET() { return endpoint(async () => { try { await db().$queryRaw`SELECT 1`; } catch { throw new ApiError(503, 'DATABASE_UNAVAILABLE', 'Cơ sở dữ liệu chưa sẵn sàng'); } return ok({ status: 'healthy', database: 'connected' }); }); }
