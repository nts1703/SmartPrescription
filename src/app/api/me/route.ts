import { requireMutationOrigin } from '@/lib/backend/identity-policy';
import { deleteOwnAccount } from '@/lib/backend/account-management';
import { deleteAccountSchema } from '@/lib/backend/account-policy';
import { readJson } from '@/lib/backend/http';
import { requireUser } from '@/lib/backend/auth';
import { endpoint, ok } from '@/lib/backend/http';
export const runtime = 'nodejs';
export async function GET() {
  return endpoint(async () => {
    const { isActive, ...user } = await requireUser();
    void isActive;
    return ok(user);
  });
}


export async function DELETE(request: Request) {

  return endpoint(async () => {

    const user = await requireUser();

    requireMutationOrigin(request);

    const input = deleteAccountSchema.parse(
      await readJson(request)
    );

    return ok(
      await deleteOwnAccount(user.id, input)
    );
  });
}
