import { endpoint, ok } from '@/lib/backend/http';

import {
  requireGuest
} from '@/lib/backend/guest-management';

import {
  requireMutationOrigin
} from '@/lib/backend/identity-policy';

import {
  prescriptionJson
} from '@/lib/backend/prescriptions';

import {
  guestCreateSchema,
  createGuestPrescription,
  listGuestPrescriptions
} from '@/lib/backend/guest-prescriptions';

export const runtime = 'nodejs';

export async function GET(request: Request) {

  return endpoint(async () => {

    const guest = await requireGuest(request);

    return ok(
      await listGuestPrescriptions(
        guest.guestSessionId
      )
    );
  });
}

export async function POST(request: Request) {

  return endpoint(async () => {

    requireMutationOrigin(request);

    const guest = await requireGuest(request);

    const input = guestCreateSchema.parse(
      await prescriptionJson(request)
    );

    return ok(
      await createGuestPrescription(
        guest.guestSessionId,
        input
      ),
      201
    );
  });
}
