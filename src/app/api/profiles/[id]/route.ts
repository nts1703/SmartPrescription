import { requireUser } from '@/lib/backend/auth';
import { endpoint, ok, readJson } from '@/lib/backend/http';
import { idSchema } from '@/lib/backend/prescriptions';
import { requireMutationOrigin } from '@/lib/backend/identity-policy';

import {
  getProfile,
  updateProfile,
  deleteProfile,
  updateProfileSchema
} from '@/lib/backend/profile-management';

export const runtime = 'nodejs';

type Context = {
  params: Promise<{ id: string }>
};

export async function GET(
  _request: Request,
  context: Context
) {
  return endpoint(async () => {

    const user = await requireUser();
    const id = idSchema.parse(
      (await context.params).id
    );

    return ok(await getProfile(user.id, id));
  });
}

export async function PATCH(
  request: Request,
  context: Context
) {
  return endpoint(async () => {

    const user = await requireUser();
    requireMutationOrigin(request);

    const id = idSchema.parse(
      (await context.params).id
    );

    const input = updateProfileSchema.parse(
      await readJson(request)
    );

    return ok(
      await updateProfile(user.id, id, input)
    );
  });
}

export async function DELETE(
  request: Request,
  context: Context
) {
  return endpoint(async () => {

    const user = await requireUser();
    requireMutationOrigin(request);

    const id = idSchema.parse(
      (await context.params).id
    );

    return ok(
      await deleteProfile(user.id, id)
    );
  });
}
