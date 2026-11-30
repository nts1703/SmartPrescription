import { getConsents } from './consent-management';
import { ApiError } from './http';

import {
  type PrescriptionOwner,
  isGuestOwner
} from './prescription-access';

export async function requireOperationConsent(
  owner: PrescriptionOwner
) {

  // Guest consent is enforced by requireGuest
  // and prescription ownership queries.

  if (isGuestOwner(owner)) {

    return {
      imageStorageAccepted: false
    };
  }

  const consents = await getConsents(owner);

  if (!consents.termsAccepted) {

    throw new ApiError(
      403,
      'CONSENT_REQUIRED',
      'Current terms must be accepted'
    );
  }

  return {
    imageStorageAccepted:
      consents.imageStorageAccepted
  };
}
