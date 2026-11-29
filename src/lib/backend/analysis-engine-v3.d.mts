export type Entry={itemId:string;ingredientId:string|null;targetId:string|null;name:string};
export type Level='UNKNOWN'|'GREEN'|'YELLOW'|'RED';
export type Hit={id:string;level:Level;evidence:string;sourceLocator:string|null;source:{name:string;citation:string;url:string|null}};
export type Alert={type:'INTERACTION'|'DUPLICATE_INGREDIENT'|'UNKNOWN_DRUG'|'INSUFFICIENT_DATA';level:Level;title:string;interactionId?:string;affectedItems?:string[];evidenceSnapshot:Record<string,unknown>};
export function screen(entries:Entry[],interactions:Map<string,Hit>):{totalIngredients:number;totalPairs:number;candidatePairs:number;unknownPairs:number;highestLevel:Level;alerts:Alert[]};
