import { endpoint, ok } from '@/lib/backend/http';

import {
  requireGuest
} from '@/lib/backend/guest-management';

import {
  requireMutationOrigin
} from '@/lib/backend/identity-policy';

import {
  idSchema,
  getPrescription,
  patchPrescription,
  patchSchema,
  prescriptionJson
} from '@/lib/backend/prescriptions';

export const runtime = 'nodejs';

type Context = {
  params: Promise<{ id: string }>
};

export async function GET(
  request: Request,
  context: Context
) {

  return endpoint(async () => {

    const guest = await requireGuest(request);

    const id = idSchema.parse(
      (await context.params).id
    );

    return ok(
      await getPrescription(guest,id)
    );
  });
}

export async function PATCH(
  request: Request,
  context: Context
) {

  return endpoint(async () => {

    requireMutationOrigin(request);

    const guest = await requireGuest(request);

    const id = idSchema.parse(
      (await context.params).id
    );

    const input = patchSchema.parse(
      await prescriptionJson(request)
    );

    return ok(
      await patchPrescription(
        guest,
        id,
        input
      )
    );
  });
}
