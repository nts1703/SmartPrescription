// Pure candidate screening: no inference of equivalence or clinical safety.
export function screen(entries, interactions) {
  const groups = new Map();
  const alerts = [];
  for (const e of entries) {
    if (!e.ingredientId) {
      alerts.push({type:'UNKNOWN_DRUG',level:'UNKNOWN',title:'Chưa đủ thông tin thành phần',affectedItems:[e.itemId],evidenceSnapshot:{candidate:true}});
      continue;
    }
    const key=e.targetId??e.ingredientId;
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(e);
  }
  for(const list of groups.values()) {
    const ids=[...new Set(list.map(e=>e.itemId))];
    if(ids.length>1) alerts.push({type:'DUPLICATE_INGREDIENT',level:'UNKNOWN',title:'Nghi trùng hoạt chất: '+list[0].name,affectedItems:ids,evidenceSnapshot:{candidate:true}});
  }
  const keys=[...groups.keys()].sort();
  let candidatePairs=0, unknownPairs=0;
  const rank={UNKNOWN:0,GREEN:1,YELLOW:2,RED:3}; let highestLevel='UNKNOWN';
  for(let i=0;i<keys.length;i++) for(let j=i+1;j<keys.length;j++) {
    const a=groups.get(keys[i]),b=groups.get(keys[j]);
    // Interactions inside one product are also candidates; not a prescribing conclusion.
    const x=a[0].targetId,y=b[0].targetId;
    const hit=x&&y?interactions.get(JSON.stringify([x,y].sort())):null;
    if(!hit||hit.level==='UNKNOWN'||hit.evidence!=='INTERACTION_FOUND'){unknownPairs++;continue;}
    candidatePairs++;
    if(rank[hit.level]>rank[highestLevel]) highestLevel=hit.level;
    alerts.push({type:'INTERACTION',level:hit.level,title:'Tương tác ứng viên: '+a[0].name+' – '+b[0].name,interactionId:hit.id,affectedItems:[...new Set([...a,...b].map(e=>e.itemId))],evidenceSnapshot:{candidate:true,sourceLocator:hit.sourceLocator,sourceLevel:hit.level,source:hit.source}});
  }
  alerts.push({type:'INSUFFICIENT_DATA',level:'UNKNOWN',title:'Chưa đủ dữ liệu đã xác minh để kết luận an toàn hoặc đánh giá liều dùng',evidenceSnapshot:{candidate:true,unknownPairs,unmappedItems:entries.filter(e=>!e.ingredientId||!e.targetId).map(e=>e.itemId)}});
  return {totalIngredients:keys.length,totalPairs:keys.length*(keys.length-1)/2,candidatePairs,unknownPairs,highestLevel,alerts};
}
