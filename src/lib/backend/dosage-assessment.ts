import {
  calculateDailyDose,
  convertUnit
} from './dosage-units.mjs';

import {
  validReview
} from './verified-risk-policy';

type DoseInput=
  Parameters<typeof calculateDailyDose>[0];

export type DoseRule={

  id:string;

  ingredientId:string;

  dataVersionId:string;

  reviewStatus:string;

  reviewedById:string|null;

  reviewedAt:Date|string|null;

  sourceLocator:string|null;

  route:string;

  dosageForm?:string|null;

  doseUnit:string;

  maxDailyDose:number|string|null;

  maxSingleDose:number|string|null;

  population?:string|null;

  indication?:string|null;

  minAgeYears?:number|null;

  maxAgeYears?:number|null;

  conditions?:unknown;

  limitations?:string|null;
};

export type DosageContext={

  ingredientId:string;

  dataVersionId:string;

  publicationStatus:string;

  route:string|null;

  dosageForm?:string|null;

  ageYears?:number|null;
};

function unknown(reason:string){

  return {

    status:'UNKNOWN' as const,

    level:'UNKNOWN' as const,

    reason,

    dailyDose:null,

    unit:null,

    ruleId:null
  };
}

function sameText(
  a:string|null|undefined,
  b:string|null|undefined
){

  return Boolean(
    a?.trim() &&
    b?.trim() &&
    a.trim().toLowerCase()===
      b.trim().toLowerCase()
  );
}

function positive(value:unknown){

  if(
    typeof value!=='number' &&
    typeof value!=='string'
  ){
    return null;
  }

  if(
    typeof value==='string' &&
    !/^\d+(?:\.\d+)?$/.test(value.trim())
  ){
    return null;
  }

  const n=Number(value);

  return Number.isFinite(n)&&n>0
    ? n
    : null;
}

export function assessDosage(

  doses:readonly DoseInput[],

  rules:readonly DoseRule[],

  context:DosageContext,

  now=new Date()
){

  if(context.publicationStatus!=='PUBLISHED'){

    return unknown(
      'CATALOG_NOT_PUBLISHED'
    );
  }

  if(!context.route?.trim()){

    return unknown(
      'MISSING_ROUTE'
    );
  }

  if(!doses.length){

    return unknown(
      'MISSING_DOSE'
    );
  }

  const applicable=rules.filter(rule=>{

    if(

      rule.reviewStatus!=='VERIFIED' ||

      !validReview(rule,now) ||

      !rule.sourceLocator?.trim() ||

      rule.ingredientId!==context.ingredientId ||

      rule.dataVersionId!==context.dataVersionId ||

      !sameText(rule.route,context.route)

    ){
      return false;
    }

    if(
      rule.dosageForm &&
      !sameText(
        rule.dosageForm,
        context.dosageForm
      )
    ){
      return false;
    }

    // Do not guess applicability of clinical
    // conditions or patient populations.

    if(
      rule.population ||
      rule.indication ||
      rule.limitations ||
      rule.conditions!=null
    ){
      return false;
    }

    const age=context.ageYears;

    if(
      rule.minAgeYears!=null ||
      rule.maxAgeYears!=null
    ){

      if(
        typeof age!=='number' ||
        !Number.isFinite(age) ||
        age<0
      ){
        return false;
      }

      if(
        rule.minAgeYears!=null &&
        age<rule.minAgeYears
      ){
        return false;
      }

      if(
        rule.maxAgeYears!=null &&
        age>rule.maxAgeYears
      ){
        return false;
      }
    }

    return true;
  });

  if(applicable.length!==1){

    return unknown(
      applicable.length===0
        ? 'NO_APPLICABLE_VERIFIED_RULE'
        : 'AMBIGUOUS_DOSAGE_RULES'
    );
  }

  const rule=applicable[0];

  const dailyLimit=positive(
    rule.maxDailyDose
  );

  if(dailyLimit===null){

    return unknown(
      'MISSING_DAILY_LIMIT'
    );
  }

  const singleLimit=positive(
    rule.maxSingleDose
  );

  if(
    rule.maxSingleDose!=null &&
    singleLimit===null
  ){

    return unknown(
      'INVALID_SINGLE_LIMIT'
    );
  }

  if(
    singleLimit!==null &&
    singleLimit>dailyLimit
  ){

    return unknown(
      'INCONSISTENT_LIMITS'
    );
  }

  let dailyTotal=0;

  let singleExceeded=false;

  for(const input of doses){

    const result=
      calculateDailyDose(input);

    if(
      result.status!=='CALCULATED' ||
      result.value===null ||
      result.unit===null
    ){

      return unknown(
        'UNRESOLVED_DOSE_INPUT'
      );
    }

    const converted=convertUnit(

      result.value,

      result.unit,

      rule.doseUnit
    );

    if(converted===null){

      return unknown(
        'INCOMPATIBLE_RULE_UNIT'
      );
    }

    dailyTotal+=converted;

    if(singleLimit!==null){

      const frequency=positive(
        input?.frequencyPerDay
      );

      if(frequency===null){

        return unknown(
          'INVALID_FREQUENCY'
        );
      }

      const singleDose=
        converted/frequency;

      if(singleDose>singleLimit){

        singleExceeded=true;
      }
    }
  }

  if(
    !Number.isFinite(dailyTotal) ||
    dailyTotal<=0
  ){

    return unknown(
      'INVALID_TOTAL_DOSE'
    );
  }

  const exceedsDaily=
    dailyTotal>dailyLimit;

  const exceeded=
    exceedsDaily||singleExceeded;

  return {

    status:exceeded

      ? 'LIMIT_EXCEEDED' as const

      : 'WITHIN_EVALUATED_LIMIT' as const,

    level:exceeded

      ? 'RED' as const

      : null,

    reason:exceedsDaily

      ? 'DAILY_LIMIT_EXCEEDED'

      : singleExceeded

        ? 'SINGLE_LIMIT_EXCEEDED'

        : null,

    dailyDose:dailyTotal,

    unit:rule.doseUnit,

    ruleId:rule.id,

    dailyLimit,

    singleLimit,

    sourceLocator:rule.sourceLocator
  };
}
