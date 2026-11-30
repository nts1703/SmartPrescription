import { endpoint, ok, expectedRequestOrigin } from '@/lib/backend/http';

import {
  requireMutationOrigin,
  guestCookie
} from '@/lib/backend/identity-policy';

import {
  getGuestState,
  startGuestSession,
  endGuestSession
} from '@/lib/backend/guest-management';

export const runtime = 'nodejs';

function secureCookie(request: Request) {
  return new URL(
    expectedRequestOrigin(request)
  ).protocol === 'https:';
}

export async function GET(request: Request) {
  return endpoint(async () =>
    ok(await getGuestState(request))
  );
}

export async function POST(request: Request) {

  return endpoint(async () => {

    requireMutationOrigin(request);

    const secure = secureCookie(request);

    const result = await startGuestSession(request);

    const response = ok(
      result.state,
      result.created ? 201 : 200
    );

    if (result.token) {

      response.headers.append(
        'Set-Cookie',
        guestCookie(result.token, secure)
      );
    }

    return response;
  });
}

export async function DELETE(request: Request) {

  return endpoint(async () => {

    requireMutationOrigin(request);

    const secure = secureCookie(request);

    const response = ok(
      await endGuestSession(request)
    );

    response.headers.append(
      'Set-Cookie',
      guestCookie(null, secure)
    );

    return response;
  });
}
