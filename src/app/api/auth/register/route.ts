import { z } from 'zod';
import { db } from '@/lib/backend/db';
import { endpoint, ok, readJson, ApiError } from '@/lib/backend/http';
import { hashPassword, limit } from '@/lib/backend/password';
export const runtime = 'nodejs';
const schema = z.object({ email: z.string().trim().toLowerCase().email().max(254), name: z.string().trim().min(1).max(100), password: z.string().min(12).max(128) }).strict();
export async function POST(request: Request) { return endpoint(async () => {
  if (process.env.NODE_ENV !== 'development') throw new ApiError(503, 'AUTH_DEMO_ONLY', 'Đăng ký thử nghiệm chưa được mở cho production');
  limit('register-global', 30, 60000);
  const data = schema.parse(await readJson(request));
  limit(`register:${data.email}`, 5, 600000);
  const passwordHash = await hashPassword(data.password);
  try {
    const user = await db().user.create({ data: { email: data.email, name: data.name, passwordHash, role: 'USER', profiles: { create: { name: data.name, relation: 'SELF' } } }, select: { id: true, email: true, name: true, role: true } });
    return ok(user, 201);
  } catch (e) { if (typeof e === 'object' && e !== null && 'code' in e && e.code === 'P2002') throw new ApiError(409, 'REGISTER_CONFLICT', 'Không thể tạo tài khoản với thông tin này'); throw e; }
}); }
