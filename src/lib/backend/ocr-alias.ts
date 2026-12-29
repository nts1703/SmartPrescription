export type Source = 'DRUG_ALIAS'|'INGREDIENT'|'INGREDIENT_ALIAS';
type Product = {id:string;name:string;strengthText:string|null;registrationNumber:string|null};
type Entry = Product & {source:Source;requiresReview:true;isConfirmed:false};
type Names = {
  aliases: {alias:string}[];
  ingredients: {
    mappingStatus:string;
    ingredient:{dataVersionId:string;name:string;aliases:{alias:string;isVerified:boolean}[]}
  }[];
};
const key=(s:string)=>s.normalize('NFC').toLowerCase().trim().replace(/\s+/g,' ');

export class ReviewNames {
  private readonly entries=new Map<string,Map<string,Entry>>();
  add(product:Product,names:Names,version:string){
    const insert=(name:string,source:Source)=>{
      const k=key(name);
      if(k.length<3 || k.length>160 || !/\p{L}/u.test(k)) return;
      const group=this.entries.get(k)??new Map<string,Entry>();
      if(!group.has(product.id)) group.set(product.id,{
        id:product.id,name:product.name,strengthText:product.strengthText,
        registrationNumber:product.registrationNumber,source,requiresReview:true,isConfirmed:false
      });
      this.entries.set(k,group);
    };
    for(const a of names.aliases) insert(a.alias,'DRUG_ALIAS');
    // Do not treat a single ingredient as the identity of a combination.
    if(names.ingredients.length!==1)return;
    const link=names.ingredients[0];
    if(link.mappingStatus!=='VERIFIED'||link.ingredient.dataVersionId!==version)return;
    insert(link.ingredient.name,'INGREDIENT');
    for(const a of link.ingredient.aliases) if(a.isVerified) insert(a.alias,'INGREDIENT_ALIAS');
  }
  lookup(query:string){
    return Array.from(this.entries.get(key(query))?.values()??[]);
  }
}
