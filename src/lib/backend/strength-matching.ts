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

  const match=/^\s*(\d+(?:[.,]\d+)?)\s*(mcg|\u00b5g|\u03bcg|mg|g|kg|ml|l|iu|ui)\s*$/iu
    .exec(raw.normalize('NFC'));

  if(!match)return null;

  // A thousands separator and a decimal point are indistinguishable here.
  // Keep the OCR text but do not compare "400.000 UI" as 400 IU.
  if (/^(iu|ui)$/iu.test(match[2]) && /^[1-9]\d*[.,]\d{3}$/u.test(match[1])) return null;

  const value=Number(
    match[1].replace(',','.')
  );

  const unit=normalizeUnit(/^ui$/i.test(match[2])?'iu':match[2]);

  if(
    !Number.isFinite(value) ||
    value<=0 ||
    !unit
  ){
    return null;
  }

  return {value,unit};
}

// Keep this evidence out of parsed single-strength fields.
export function combinationEvidence(line:string){
  const terms=line.match(/(?<![\p{L}\d.,+\-])\d+(?:[.,]\d+)?\s*(?:mcg|mg|g|[µμ]g)(?![\p{L}\d])\s*[+/]\s*\d+(?:[.,]\d+)?\s*(?:mcg|mg|g|[µμ]g)(?![\p{L}\d])/giu);
  if(terms?.length!==1)return null;
  const rest=line.replace(terms[0],'');
  return /[+/]|\d\s*(?:mg|mcg|g|ml|iu|ui|%)/iu.test(rest)?null:terms[0];
}

export function compareStrength(
  observed:string|null|undefined,
  catalog:string|null|undefined
):StrengthComparison{

  if(observed && catalog && /[+/]/.test(observed) && /[+/]/.test(catalog)){
    const left=observed.split(/[+/]/);
    const right=catalog.split(/[+/]/);
    if(left.length!==2 || right.length!==2)return 'UNKNOWN';
    const mass=/^\s*\d+(?:[.,]\d+)?\s*(?:mg|mcg|g|[µμ]g)\s*$/iu;
    if(![...left,...right].every(part=>mass.test(part) && parseSimpleStrength(part)!==null))return 'UNKNOWN';
    // Only compare ordered numerical components. No ingredient equivalence.
    if(left.every((part,i)=>compareStrength(part,right[i])==='COMPATIBLE'))return 'COMPATIBLE';
    if(left.every((part,i)=>compareStrength(part,right[1-i])==='COMPATIBLE'))return 'UNKNOWN';
    return 'INCOMPATIBLE';
  }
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
