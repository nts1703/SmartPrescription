import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { z } from 'zod';
import { db } from './db';
import { limit, verifyPassword } from './password';
import { ApiError } from './http';
const credentialsSchema = z.object({ email: z.string().trim().toLowerCase().email().max(254), password: z.string().min(1).max(128) });
export const { handlers, auth } = NextAuth({
  session: { strategy: 'jwt', maxAge: 8 * 60 * 60 },
  providers: [Credentials({ credentials: { email: { type: 'email' }, password: { type: 'password' } },
    async authorize(input) {
      if (process.env.NODE_ENV !== "development") return null;
      const parsed = credentialsSchema.safeParse(input);
      if (!parsed.success) return null;
      const { email, password } = parsed.data;
      try { limit('login-global', 120, 60000); limit(`login:${email}`, 10, 600000); } catch { return null; }
      const user = await db().user.findUnique({ where: { email }, select: { id: true, email: true, name: true, passwordHash: true, isActive: true } });
      if (!(await verifyPassword(password, user?.passwordHash)) || !user?.isActive) return null;
      return { id: user.id, email: user.email, name: user.name };
    }
  })],
  callbacks: { session({ session, token }) { return { ...session, user: { ...session.user, id: token.sub ?? '' } }; } }
});
export async function requireUser() {
  if (process.env.NODE_ENV !== "development") throw new ApiError(503, "AUTH_DEMO_ONLY", "Xác thực thử nghiệm chưa được mở cho production");
  const session = await auth();
  const id = session?.user?.id;
  if (!id) throw new ApiError(401, 'UNAUTHENTICATED', 'Cần đăng nhập');
  const user = await db().user.findUnique({ where: { id }, select: { id: true, email: true, name: true, role: true, isActive: true } });
  if (!user?.isActive) throw new ApiError(401, 'UNAUTHENTICATED', 'Phiên không hợp lệ');
  return user;
}
export async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== 'ADMIN') throw new ApiError(403, 'FORBIDDEN', 'Không có quyền truy cập');
  return user;
}
