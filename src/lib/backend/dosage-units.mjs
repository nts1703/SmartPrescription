const UNITS = new Map([
  ['mcg', {dimension:'mass',factor:0.001}],
  ['mg',  {dimension:'mass',factor:1}],
  ['g',   {dimension:'mass',factor:1000}],
  ['kg',  {dimension:'mass',factor:1000000}],
  ['ml',  {dimension:'volume',factor:1}],
  ['l',   {dimension:'volume',factor:1000}],
  ['iu',  {dimension:'activity',factor:1}]
]);

function positive(value) {

  if(
    typeof value!=='number' &&
    typeof value!=='string'
  ) return null;

  if(
    typeof value==='string' &&
    !/^\\d+(?:\\.\\d+)?$/.test(value.trim())
  ) return null;

  const n=Number(value);

  return Number.isFinite(n)&&n>0?n:null;
}

export function normalizeUnit(unit) {

  if(typeof unit!=='string') return null;

  const key=unit.trim()
    .toLowerCase()
    .replace(/[µμ]/g,'u');

  const normalized=key==='ug'?'mcg':key;

  return UNITS.has(normalized)
    ? normalized
    : null;
}

export function convertUnit(value,from,to) {

  const n=positive(value);

  const a=UNITS.get(normalizeUnit(from));
  const b=UNITS.get(normalizeUnit(to));

  if(
    n===null ||
    !a ||
    !b ||
    a.dimension!==b.dimension
  ) return null;

  const result=n*(a.factor/b.factor);

  return Number.isFinite(result)&&result>0
    ? result
    : null;
}

export function calculateDailyDose(input) {

  const unknown=reason=>({
    status:'UNKNOWN',
    value:null,
    unit:null,
    reason
  });

  if(!input||input.verified!==true) {

    return unknown('UNVERIFIED_INPUT');
  }

  const strength=positive(input.strengthValue);
  const amount=positive(input.dosePerIntake);
  const frequency=positive(input.frequencyPerDay);
  const unit=normalizeUnit(input.strengthUnit);

  if(
    strength===null ||
    amount===null ||
    frequency===null ||
    !unit
  ) {

    return unknown('INVALID_OR_MISSING_INPUT');
  }

  if(input.scheduleIndeterminate===true) {

    return unknown('INDETERMINATE_SCHEDULE');
  }

  let unitsPerIntake;

  if(input.basis==='PER_UNIT') {

    if(
      typeof input.basisUnit!=='string' ||
      !['tablet','capsule','unit'].includes(
        input.basisUnit
      ) ||
      input.doseUnit!==input.basisUnit ||
      input.denominatorValue!=null ||
      input.denominatorUnit!=null
    ) {

      return unknown('INCOMPATIBLE_DOSE_UNIT');
    }

    unitsPerIntake=amount;

  } else if(input.basis==='CONCENTRATION') {

    const denominator=positive(
      input.denominatorValue
    );

    if(
      denominator===null ||
      !input.denominatorUnit
    ) {

      return unknown('INVALID_DENOMINATOR');
    }

    const converted=convertUnit(
      amount,
      input.doseUnit,
      input.denominatorUnit
    );

    if(converted===null) {

      return unknown('INCOMPATIBLE_DOSE_UNIT');
    }

    unitsPerIntake=converted/denominator;

  } else {

    return unknown('UNKNOWN_STRENGTH_BASIS');
  }

  const value=
    strength*unitsPerIntake*frequency;

  if(!Number.isFinite(value)||value<=0) {

    return unknown('INVALID_RESULT');
  }

  return {
    status:'CALCULATED',
    value,
    unit,
    reason:null
  };
}
