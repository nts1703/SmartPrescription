import { endpoint, ok, readJson } from '@/lib/backend/http';

import {
  requireMutationOrigin
} from '@/lib/backend/identity-policy';

import {
  completeResetSchema
} from '@/lib/backend/password-reset-policy';

import {
  completePasswordReset
} from '@/lib/backend/password-reset-management';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  return endpoint(async () => {

    requireMutationOrigin(request);

    const input = completeResetSchema.parse(
      await readJson(request)
    );

    return ok(
      await completePasswordReset(input)
    );
  });
}
