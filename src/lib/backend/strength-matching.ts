import {
  normalizeUnit,
  convertUnit
} from './dosage-units.mjs';

export type StrengthComparison =
  'COMPATIBLE' |
  'INCOMPATIBLE' |
  'UNKNOWN';

export function parseSimpleStrength(
  raw:string|null|undefined
){

  if(typeof raw!=='string') return null;

  const match=/^\s*(\d+(?:[.,]\d+)?)\s*(mcg|\u00b5g|\u03bcg|mg|g|kg|ml|l|iu)\s*$/iu
    .exec(raw.normalize('NFC'));

  if(!match)return null;

  const value=Number(
    match[1].replace(',','.')
  );

  const unit=normalizeUnit(match[2]);

  if(
    !Number.isFinite(value) ||
    value<=0 ||
    !unit
  ){
    return null;
  }

  return {value,unit};
}

export function compareStrength(
  observed:string|null|undefined,
  catalog:string|null|undefined
):StrengthComparison{

  const a=parseSimpleStrength(observed);
  const b=parseSimpleStrength(catalog);

  if(!a||!b)return 'UNKNOWN';

  const converted=convertUnit(
    a.value,
    a.unit,
    b.unit
  );

  if(converted===null)return 'UNKNOWN';

  // The same dimension does not imply
  // clinical equivalence or matching drug identity.

  const difference=Math.abs(
    converted-b.value
  );

  const tolerance=
    Math.max(converted,b.value)*1e-9;

  return difference<=tolerance
    ? 'COMPATIBLE'
    : 'INCOMPATIBLE';
}

export function filterStrengthCandidates<
  T extends {strengthText:string|null}
>(
  observed:string|null,
  candidates:readonly T[]
){

  return candidates
    .map(candidate=>({

      ...candidate,

      strengthComparison:compareStrength(
        observed,
        candidate.strengthText
      )
    }))
    .filter(candidate=>
      candidate.strengthComparison!==
        'INCOMPATIBLE'
    );
}
