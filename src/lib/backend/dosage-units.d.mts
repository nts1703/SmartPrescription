export function normalizeUnit(
  unit:unknown
):string|null;

export function convertUnit(
  value:unknown,
  from:unknown,
  to:unknown
):number|null;

export type DailyDoseInput={
  verified:boolean;
  strengthValue:number|string;
  strengthUnit:string;
  dosePerIntake:number|string;
  doseUnit:string;
  frequencyPerDay:number|string;
  basis:'PER_UNIT'|'CONCENTRATION';
  basisUnit?:string;
  denominatorValue?:number|string|null;
  denominatorUnit?:string|null;
  scheduleIndeterminate?:boolean;
};

export type DailyDoseResult={
  status:'CALCULATED'|'UNKNOWN';
  value:number|null;
  unit:string|null;
  reason:string|null;
};

export function calculateDailyDose(
  input:DailyDoseInput|null|undefined
):DailyDoseResult;
