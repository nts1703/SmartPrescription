import { z } from 'zod';

export const deleteAccountSchema = z.object({
  password: z.string().min(1).max(128),
  confirm: z.literal(true)
}).strict();

export function canDeleteOwnAccount(
  actorId: unknown,
  targetId: unknown,
  role: unknown,
  isActive: unknown
) {
  return (
    typeof actorId === 'string' &&
    actorId.length > 0 &&
    actorId === targetId &&
    role === 'USER' &&
    isActive === true
  );
}

export function resetHashValid(
  value: unknown
): value is string {
  return (
    typeof value === 'string' &&
    /^[a-f0-9]{64}$/.test(value)
  );
}
