import {z} from 'zod';

const dateSchema=z.string()

  .regex(/^\d{4}-\d{2}-\d{2}$/)

  .refine(value=>{

    const date=new Date(
      value+'T00:00:00.000Z'
    );

    return Number.isFinite(
      date.getTime()
    ) &&

    date.toISOString()
      .slice(0,10)===value;
  });

export const historyQuerySchema=z.object({

  page:z.coerce.number()
    .int().min(1).max(1000)
    .default(1),

  limit:z.coerce.number()
    .int().min(1).max(50)
    .default(20),

  profileId:z.string()
    .regex(/^[A-Za-z0-9_-]+$/)
    .min(1).max(120)
    .optional(),

  q:z.string()
    .trim().max(120)
    .default(''),

  from:dateSchema.optional(),

  to:dateSchema.optional(),

  status:z.enum([
    'CONFIRMED',
    'ANALYZED'
  ]).optional()

}).strict().refine(

  input=>!input.from ||
    !input.to ||
    input.from<=input.to,

  {
    message:'Invalid date range'
  }
);

export function eligibleHistory(

  status:string,

  revision:number,

  confirmedRevision:number|null
){

  return (

    [
      'CONFIRMED',
      'ANALYZED'
    ].includes(status) &&

    Number.isSafeInteger(revision) &&

    revision>0 &&

    revision===confirmedRevision
  );
}

export function eligibleActiveMedication(

  prescription:{

    status:string;

    revision:number;

    confirmedRevision:number|null;
  },

  item:{

    isConfirmed:boolean;

    usageStatus:string;
  }
){

  return eligibleHistory(

    prescription.status,

    prescription.revision,

    prescription.confirmedRevision

  ) &&

    item.isConfirmed===true &&

    item.usageStatus==='ACTIVE';
}
