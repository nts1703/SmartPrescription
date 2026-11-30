export type RiskLevel =
  'RED' |
  'YELLOW' |
  'GREEN' |
  'UNKNOWN';

export type VerifiedInteraction = {

  id:string;

  ingredientAId:string;

  ingredientBId:string;

  dataVersionId:string;

  level:string;

  evidence:string;

  sourceSeverity?:string|null;

  reviewStatus:string;

  reviewedById?:string|null;

  reviewedAt?:Date|string|null;

  sourceLocator?:string|null;

  source?:{
    name?:string|null
  }|null;
};

export type PairContext = {

  ingredientAId:string;

  ingredientBId:string;

  dataVersionId:string;

  publicationStatus:string;

  mappingVerified:boolean;
};

function nonempty(value:unknown):value is string{

  return typeof value==='string' &&
    value.trim().length>0;
}

export function validReview(
  row:{
    reviewedById?:string|null;
    reviewedAt?:Date|string|null;
  },
  now=new Date()
){

  if(
    !nonempty(row.reviewedById) ||
    !row.reviewedAt
  ){
    return false;
  }

  const time=new Date(
    row.reviewedAt
  ).getTime();

  return Number.isFinite(time) &&
    Number.isFinite(now.getTime()) &&
    time<=now.getTime();
}

export function verifiedInteractionLevel(
  row:VerifiedInteraction|null,
  context:PairContext,
  now=new Date()
):RiskLevel{

  if(
    !row ||
    context.publicationStatus!=='PUBLISHED' ||
    context.mappingVerified!==true ||
    row.reviewStatus!=='VERIFIED' ||
    !validReview(row,now) ||
    !nonempty(row.sourceLocator) ||
    !nonempty(row.source?.name) ||
    !nonempty(row.id) ||
    !nonempty(context.dataVersionId) ||
    row.dataVersionId!==context.dataVersionId
  ){
    return 'UNKNOWN';
  }

  const expected=[
    context.ingredientAId,
    context.ingredientBId
  ].sort();

  const actual=[
    row.ingredientAId,
    row.ingredientBId
  ].sort();

  if(
    !expected.every(nonempty) ||
    expected[0]===expected[1] ||
    actual[0]!==expected[0] ||
    actual[1]!==expected[1]
  ){
    return 'UNKNOWN';
  }

  if(
    row.evidence==='REVIEWED_NO_INTERACTION' &&
    row.level==='GREEN'
  ){
    return 'GREEN';
  }

  if(row.evidence!=='INTERACTION_FOUND'){
    return 'UNKNOWN';
  }

  const severity=String(
    row.sourceSeverity??''
  ).trim().toLowerCase();

  if(
    severity==='major' &&
    row.level==='RED'
  ){
    return 'RED';
  }

  if(
    ['moderate','minor'].includes(severity) &&
    row.level==='YELLOW'
  ){
    return 'YELLOW';
  }

  return 'UNKNOWN';
}

export function assessmentCompleteness(
  totalPairs:number,
  verifiedPairs:number,
  unresolvedItems:number
){

  const counts=[
    totalPairs,
    verifiedPairs,
    unresolvedItems
  ];

  if(
    !counts.every(
      value=>Number.isSafeInteger(value) &&
        value>=0
    ) ||
    verifiedPairs>totalPairs
  ){
    throw new Error(
      'INVALID_ASSESSMENT_COUNTS'
    );
  }

  const unknownPairs=
    totalPairs-verifiedPairs;

  return {

    totalPairs,

    verifiedPairs,

    unknownPairs,

    unresolvedItems,

    complete:
      totalPairs>0 &&
      unknownPairs===0 &&
      unresolvedItems===0,

    coverage:
      totalPairs>0
        ? verifiedPairs/totalPairs
        : null
  };
}

export function summarizeVerifiedRisk(
  pairLevels:readonly RiskLevel[],

  otherLevels:readonly RiskLevel[]=[],

  unresolvedItems=0
){

  const all=[
    ...pairLevels,
    ...otherLevels
  ];

  if(all.some(level=>
    ![
      'RED','YELLOW','GREEN','UNKNOWN'
    ].includes(level)
  )){
    throw new Error('INVALID_RISK_LEVEL');
  }

  const completeness=
    assessmentCompleteness(
      pairLevels.length,
      pairLevels.filter(
        level=>level!=='UNKNOWN'
      ).length,
      unresolvedItems
    );

  let highestLevel:RiskLevel='UNKNOWN';

  if(all.includes('RED')){

    highestLevel='RED';

  }else if(all.includes('YELLOW')){

    highestLevel='YELLOW';

  }else if(
    completeness.complete &&
    pairLevels.every(
      level=>level==='GREEN'
    ) &&
    !otherLevels.includes('UNKNOWN')
  ){

    highestLevel='GREEN';
  }

  return {

    ...completeness,

    highestLevel,

    otherUnknownCount:
      otherLevels.filter(
        level=>level==='UNKNOWN'
      ).length,

    fullyAssessed:
      completeness.complete &&
      !otherLevels.includes('UNKNOWN')
  };
}

export type DuplicateEntry={

  itemId:string;

  ingredientId:string|null;

  identityVerified:boolean;
};

export function duplicateIngredientLevel(
  entries:readonly DuplicateEntry[],
  publicationStatus:string
):RiskLevel|null{

  const groups=
    new Map<string,DuplicateEntry[]>();

  for(const entry of entries){

    if(
      !nonempty(entry.ingredientId) ||
      !nonempty(entry.itemId)
    ){
      continue;
    }

    const group=
      groups.get(entry.ingredientId)??[];

    group.push(entry);

    groups.set(
      entry.ingredientId,
      group
    );
  }

  let suspected=false;

  for(const group of groups.values()){

    const itemIds=new Set(
      group.map(entry=>entry.itemId)
    );

    if(itemIds.size<2)continue;

    suspected=true;

    const verifiedIds=new Set(
      group
        .filter(entry=>
          entry.identityVerified===true
        )
        .map(entry=>entry.itemId)
    );

    if(
      publicationStatus==='PUBLISHED' &&
      verifiedIds.size>=2
    ){
      return 'YELLOW';
    }
  }

  return suspected
    ? 'UNKNOWN'
    : null;
}
