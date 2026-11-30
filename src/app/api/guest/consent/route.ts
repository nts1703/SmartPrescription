import { endpoint, ok, readJson } from '@/lib/backend/http';

import {
  requireMutationOrigin,
  guestConsentSchema
} from '@/lib/backend/identity-policy';

import {
  acceptGuestConsent
} from '@/lib/backend/guest-management';

export const runtime = 'nodejs';

export async function POST(request: Request) {

  return endpoint(async () => {

    requireMutationOrigin(request);

    guestConsentSchema.parse(
      await readJson(request)
    );

    return ok(
      await acceptGuestConsent(request)
    );
  });
}
