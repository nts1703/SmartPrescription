import { requireUser } from '@/lib/backend/auth';
import { endpoint, ok, readJson } from '@/lib/backend/http';

import {
  requireMutationOrigin,
  consentSchema
} from '@/lib/backend/identity-policy';

import {
  getConsents,
  updateConsent
} from '@/lib/backend/consent-management';

export const runtime = 'nodejs';

export async function GET() {
  return endpoint(async () => {
    const user = await requireUser();
    return ok(await getConsents(user.id));
  });
}

export async function POST(request: Request) {
  return endpoint(async () => {

    const user = await requireUser();
    requireMutationOrigin(request);

    const input = consentSchema.parse(
      await readJson(request)
    );

    return ok(
      await updateConsent(user.id, input)
    );
  });
}
