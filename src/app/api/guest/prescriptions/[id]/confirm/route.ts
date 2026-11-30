import { endpoint, ok } from '@/lib/backend/http';

import {
  requireGuest
} from '@/lib/backend/guest-management';

import {
  requireMutationOrigin
} from '@/lib/backend/identity-policy';

import {
  idSchema,
  confirmSchema,
  confirmPrescription,
  prescriptionJson
} from '@/lib/backend/prescriptions';

export const runtime = 'nodejs';

type Context = {
  params: Promise<{ id: string }>
};

export async function POST(
  request: Request,
  context: Context
) {

  return endpoint(async () => {

    requireMutationOrigin(request);

    const guest = await requireGuest(request);

    const id = idSchema.parse(
      (await context.params).id
    );

    const input = confirmSchema.parse(
      await prescriptionJson(request)
    );

    return ok(
      await confirmPrescription(
        guest,
        id,
        input
      )
    );
  });
}
