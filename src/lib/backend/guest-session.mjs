export const IDLE_TIMEOUT_MS=30*60*1000;
export const ABSOLUTE_TIMEOUT_MS=24*60*60*1000;

function timestamp(value){
  if(value===null||value===undefined){
    return NaN;
  }
  if(value instanceof Date){
    return value.getTime();
  }
  if(typeof value==='string'){
    return Date.parse(value);
  }
  if(typeof value==='number'){
    return value;
  }
  return NaN;
}

export function guestSessionState(session,now=Date.now()){

  if(!session)return 'NOT_FOUND';

  if(session.revokedAt!==null&&
     session.revokedAt!==undefined){
    return 'REVOKED';
  }

  const created=timestamp(session.createdAt);
  const activity=timestamp(session.lastActivityAt);
  const expires=timestamp(session.expiresAt);
  const current=timestamp(now);

  if(![created,activity,expires,current]
      .every(Number.isFinite)){
    return 'INVALID';
  }

  if(
    activity<created||
    activity>expires||
    current<created||
    current<activity||
    expires<=created||
    expires-created>ABSOLUTE_TIMEOUT_MS
  ){
    return 'INVALID';
  }

  if(
    current>=expires||
    current-created>=ABSOLUTE_TIMEOUT_MS
  ){
    return 'EXPIRED_ABSOLUTE';
  }

  if(current-activity>=IDLE_TIMEOUT_MS){
    return 'EXPIRED_IDLE';
  }

  return 'ACTIVE';
}

export function hasGuestConsent(
  session,
  requiredVersion,
  now=Date.now()
){

  if(guestSessionState(session,now)!=='ACTIVE'){
    return false;
  }

  if(
    typeof requiredVersion!=='string'||
    !requiredVersion.trim()||
    session.consentVersion!==requiredVersion
  ){
    return false;
  }

  const accepted=timestamp(
    session.consentAcceptedAt
  );

  return Number.isFinite(accepted)&&
    accepted>=timestamp(session.createdAt)&&
    accepted<=timestamp(now)&&
    accepted<=timestamp(session.expiresAt);
}
