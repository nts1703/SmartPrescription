export type GuestSessionInput={
  createdAt:Date|string|number;
  lastActivityAt:Date|string|number;
  expiresAt:Date|string|number;
  revokedAt?:Date|string|number|null;
  consentVersion?:string|null;
  consentAcceptedAt?:Date|string|number|null;
};

export const IDLE_TIMEOUT_MS:number;
export const ABSOLUTE_TIMEOUT_MS:number;

export function guestSessionState(
  session:GuestSessionInput|null|undefined,
  now?:Date|string|number
):'NOT_FOUND'|'REVOKED'|'INVALID'|
  'EXPIRED_ABSOLUTE'|'EXPIRED_IDLE'|'ACTIVE';

export function hasGuestConsent(
  session:GuestSessionInput|null|undefined,
  requiredVersion:string,
  now?:Date|string|number
):boolean;
