import {z} from 'zod';

const id=z.string()
  .min(1)
  .max(120)
  .regex(/^[A-Za-z0-9_-]+$/);

const note=z.string()
  .trim()
  .min(10)
  .max(1000);

const expectedUpdatedAt=
  z.string().datetime({offset:true});

const reviewStatus=z.enum([
  'NEEDS_REVIEW',
  'VERIFIED',
  'REJECTED'
]);

export const governanceSchema=
  z.discriminatedUnion('action',[

    z.object({

      action:z.literal('CREATE_VERSION'),

      version:z.string()
        .trim()
        .min(3)
        .max(120)
        .regex(/^[A-Za-z0-9._-]+$/),

      description:z.string()
        .trim()
        .min(1)
        .max(500)

    }).strict(),

    z.object({

      action:z.literal('CHANGE_VERSION_STATUS'),

      versionId:id,

      status:z.enum([
        'DRAFT',
        'IN_REVIEW'
      ]),

      expectedUpdatedAt

    }).strict(),

    z.object({

      action:z.literal('REVIEW_MAPPING'),

      id,

      reviewStatus,

      expectedUpdatedAt,

      sourceLocator:z.string()
        .trim()
        .min(1)
        .max(500),

      note

    }).strict(),

    z.object({

      action:z.literal('REVIEW_DRUG_INGREDIENT'),

      id,

      mappingStatus:z.enum([
        'NEEDS_REVIEW',
        'VERIFIED'
      ]),

      expectedReviewedAt:z.string()
        .datetime({offset:true})
        .nullable(),

      sourceLocator:z.string()
        .trim()
        .min(1)
        .max(500),

      note

    }).strict(),

    z.object({

      action:z.literal('REVIEW_INTERACTION'),

      id,

      reviewStatus,

      expectedUpdatedAt,

      sourceLocator:z.string()
        .trim()
        .min(1)
        .max(500),

      sourceSeverity:z.enum([
        'Major',
        'Moderate',
        'Minor',
        'Unknown'
      ]).nullable().optional(),

      mechanism:z.string()
        .trim()
        .max(1000)
        .optional(),

      clinicalEffect:z.string()
        .trim()
        .max(1000)
        .optional(),

      recommendation:z.string()
        .trim()
        .max(1000)
        .optional(),

      note

    }).strict()
  ]);

export type GovernanceInput=
  z.infer<typeof governanceSchema>;

export function canChangeVersionStatus(

  current:string,

  next:string

){

  return (

    current==='DRAFT' &&
    next==='IN_REVIEW'

  ) || (

    current==='IN_REVIEW' &&
    next==='DRAFT'
  );
}

export function canReviewVersion(
  status:string
){

  return status==='IN_REVIEW';
}

export function reviewTimestampMatches(

  stored:Date,

  expected:string
){

  return (

    Number.isFinite(
      stored.getTime()
    ) &&

    stored.getTime()===
      new Date(expected).getTime()
  );
}

export function validateInteractionEvidence(

  row:{

    level:string;

    evidence:string;

    sourceSeverity:string|null;

    sourceLocator:string|null;

    mechanism:string|null;

    clinicalEffect:string|null;

    recommendation:string|null;
  }

){

  if(!row.sourceLocator?.trim()){

    return false;
  }

  if(

    row.level==='GREEN' &&

    row.evidence===
      'REVIEWED_NO_INTERACTION'

  ){

    return true;
  }

  if(
    row.evidence!=='INTERACTION_FOUND'
  ){

    return false;
  }

  const severity=
    row.sourceSeverity
      ?.trim()
      .toLowerCase();

  const levelConsistent=

    (
      severity==='major' &&
      row.level==='RED'
    ) ||

    (
      ['moderate','minor'].includes(
        severity??''
      ) &&
      row.level==='YELLOW'
    );

  return (

    levelConsistent &&

    Boolean(
      row.mechanism?.trim()
    ) &&

    Boolean(
      row.clinicalEffect?.trim()
    ) &&

    Boolean(
      row.recommendation?.trim()
    )
  );
}

export function canSubmitForReview(

  counts:{

    drugs:number;

    ingredients:number;

    imports:number;

    incompleteImports:number;
  }

){

  return (

    Object.values(counts).every(
      n=>Number.isSafeInteger(n)&&n>=0
    ) &&

    counts.drugs>0 &&

    counts.ingredients>0 &&

    counts.imports>0 &&

    counts.incompleteImports===0
  );
}
