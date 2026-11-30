import { endpoint, ok, readJson } from '@/lib/backend/http';

import {
  requireMutationOrigin
} from '@/lib/backend/identity-policy';

import {
  requestResetSchema
} from '@/lib/backend/password-reset-policy';

import {
  requestPasswordReset
} from '@/lib/backend/password-reset-management';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  return endpoint(async () => {

    requireMutationOrigin(request);

    const input = requestResetSchema.parse(
      await readJson(request)
    );

    return ok(
      await requestPasswordReset(input),
      202
    );
  });
}
