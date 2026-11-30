import {
  verifiedInteractionLevel,
  summarizeVerifiedRisk,
  duplicateIngredientLevel,
  type VerifiedInteraction,
  type RiskLevel
} from './verified-risk-policy';

export type VerifiedEntry={

  itemId:string;

  ingredientId:string|null;

  targetId:string|null;

  name:string;

  identityVerified:boolean;

  mappingVerified:boolean;
};

export function evaluateVerifiedAnalysis(

  entries:readonly VerifiedEntry[],

  interactions:ReadonlyMap<
    string,
    VerifiedInteraction
  >,

  version:{
    id:string;
    status:string;
  }

){

  const groups=
    new Map<string,VerifiedEntry[]>();

  const unresolvedItems=
    new Set<string>();

  const pairLevels:RiskLevel[]=[];

  const duplicateLevels:RiskLevel[]=[];

  const pairs:Array<{

    ingredientAId:string;

    ingredientBId:string;

    targetAId:string|null;

    targetBId:string|null;

    interactionId:string|null;

    level:RiskLevel;

    affectedItems:string[];

  }>=[];

  const duplicates:Array<{

    ingredientId:string;

    level:RiskLevel;

    affectedItems:string[];

  }>=[];

  for(const entry of entries){

    if(
      !entry.ingredientId ||
      !entry.identityVerified ||
      !entry.targetId ||
      !entry.mappingVerified
    ){

      unresolvedItems.add(
        entry.itemId
      );
    }

    if(!entry.ingredientId){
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

  function target(
    group:VerifiedEntry[]
  ){

    const targets=new Set(
      group.map(e=>e.targetId)
    );

    return targets.size===1
      ? [...targets][0]
      : null;
  }

  function verified(
    group:VerifiedEntry[]
  ){

    return Boolean(target(group)) &&
      group.every(entry=>

        entry.identityVerified &&
        entry.mappingVerified
      );
  }

  for(const [ingredientId,group]
      of groups){

    if(!verified(group)){

      for(const entry of group){

        unresolvedItems.add(
          entry.itemId
        );
      }
    }

    const duplicate=
      duplicateIngredientLevel(
        group,
        version.status
      );

    if(duplicate!==null){

      duplicateLevels.push(
        duplicate
      );

      duplicates.push({

        ingredientId,

        level:duplicate,

        affectedItems:[
          ...new Set(
            group.map(
              entry=>entry.itemId
            )
          )
        ]
      });
    }
  }

  const keys=[
    ...groups.keys()
  ].sort();

  for(let i=0;i<keys.length;i++){

    for(let j=i+1;j<keys.length;j++){

      const a=groups.get(keys[i])!;

      const b=groups.get(keys[j])!;

      const x=target(a);

      const y=target(b);

      const hit=x&&y&&x!==y

        ? interactions.get(
          JSON.stringify(
            [x,y].sort()
          )
        )??null

        : null;

      const level=x&&y&&x!==y

        ? verifiedInteractionLevel(
          hit,
          {
            ingredientAId:x,
            ingredientBId:y,

            dataVersionId:version.id,

            publicationStatus:
              version.status,

            mappingVerified:
              verified(a)&&verified(b)
          }
        )

        : 'UNKNOWN';

      pairLevels.push(level);

      pairs.push({

        ingredientAId:keys[i],

        ingredientBId:keys[j],

        targetAId:x,

        targetBId:y,

        interactionId:
          hit?.id??null,

        level,

        affectedItems:[
          ...new Set(
            [...a,...b]
              .map(entry=>entry.itemId)
          )
        ]
      });
    }
  }

  const summary=summarizeVerifiedRisk(

    pairLevels,

    duplicateLevels,

    unresolvedItems.size
  );

  return {

    ...summary,

    totalIngredients:keys.length,

    unresolvedItemIds:[
      ...unresolvedItems
    ],

    pairs,

    duplicates,

    clinicalVerified:
      summary.fullyAssessed
  };
}
