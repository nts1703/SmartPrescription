import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildFuzzyCatalogEntry,
  rankFuzzyCatalogEntries,
  parseDrugSearchParams,
  parseDrugGroupVariantParams,
  normalizeDrugGroupKey,
  searchDrugs,
  listDrugGroupVariants
} from '../src/lib/backend/catalog';

const sampleEntries = [
  buildFuzzyCatalogEntry({
    id: 'drug-1',
    name: 'Augmentin 625mg tablets',
    dosageForm: 'Viên nén bao phim',
    manufacturer: 'SmithKline Beecham'
  }),
  buildFuzzyCatalogEntry({
    id: 'drug-2',
    name: 'Paracetamol 500mg',
    dosageForm: 'Viên nén',
    manufacturer: 'DHG Pharma'
  }),
  buildFuzzyCatalogEntry({
    id: 'drug-3',
    name: 'Amoxicillin 500mg',
    dosageForm: 'Viên nang cứng',
    manufacturer: 'Imexpharm'
  }),
  buildFuzzyCatalogEntry({
    id: 'drug-4',
    name: 'Efferalgan 500mg',
    dosageForm: 'Viên nén sủi bọt',
    manufacturer: 'UPSA'
  })
];

test('UT-CATALOG-FUZZY-001 | Match misspelled Augmentin (BUG-09)', () => {
  const results = rankFuzzyCatalogEntries('Augmetin', sampleEntries);
  assert.equal(results.length, 1);
  assert.equal(results[0].id, 'drug-1');
  assert.ok(results[0].score >= 0.85);
});

test('UT-CATALOG-FUZZY-002 | Match misspelled Paracetamol and Amoxicillin (BUG-09)', () => {
  const para = rankFuzzyCatalogEntries('Paracetmol', sampleEntries);
  assert.equal(para[0]?.id, 'drug-2');

  const amox = rankFuzzyCatalogEntries('Amoxcilin', sampleEntries);
  assert.equal(amox[0]?.id, 'drug-3');
});

test('UT-CATALOG-FUZZY-003 | Respect dosageForm and manufacturer filters during fuzzy search', () => {
  const filteredOut = rankFuzzyCatalogEntries('Paracetmol', sampleEntries, {
    dosageForm: 'Viên nang'
  });
  assert.equal(filteredOut.length, 0);

  const matched = rankFuzzyCatalogEntries('Paracetmol', sampleEntries, {
    manufacturer: 'DHG'
  });
  assert.equal(matched[0]?.id, 'drug-2');
});

test('UT-CATALOG-FUZZY-004 | Reject too-short queries and unrelated noise', () => {
  assert.equal(rankFuzzyCatalogEntries('ab', sampleEntries).length, 0);
  assert.equal(rankFuzzyCatalogEntries('xyzqwerty', sampleEntries).length, 0);
});

test('UT-CATALOG-GROUP-001 | Parse grouped search and multi-dimensional filters', () => {
  assert.deepEqual(parseDrugSearchParams(new URLSearchParams(
    'q=para&grouped=1&dosageForm=tablet&strength=500mg&manufacturer=DHG&page=2&limit=10'
  )), {
    q:'para',grouped:'1',dosageForm:'tablet',strength:'500mg',manufacturer:'DHG',page:2,limit:10
  });
});

test('UT-CATALOG-GROUP-002 | Normalize group keys and parse variant filters', () => {
  assert.equal(normalizeDrugGroupKey('  Paracetamol   500MG '),'paracetamol');
  assert.deepEqual(parseDrugGroupVariantParams(new URLSearchParams(
    'name=Paracetamol%20500mg&manufacturer=DHG&strength=500&dosageForm=tablet&page=3&limit=5'
  )), {
    name:'Paracetamol 500mg',manufacturer:'DHG',strength:'500',dosageForm:'tablet',page:3,limit:5
  });
});

test('UT-CATALOG-GROUP-002A | Strip trailing strength and concentration without merging combinations', () => {
  const singleIngredientVariants=[
    'Paracetamol','Paracetamol 500mg','Paracetamol 500 mg','Paracetamol 500',
    'Paracetamol 325mg','Paracetamol 650','Paracetamol 250mg/5ml','Paracetamol 10%'
  ];
  assert.deepEqual([...new Set(singleIngredientVariants.map(normalizeDrugGroupKey))],['paracetamol']);
  assert.notEqual(normalizeDrugGroupKey('Paracetamol + Cafein 65mg'),normalizeDrugGroupKey('Paracetamol 500mg'));
  assert.notEqual(normalizeDrugGroupKey('Para Extra'),normalizeDrugGroupKey('Paracetamol'));
});

test('UT-CATALOG-GROUP-003 | Apply strength filter in fuzzy variant matches', () => {
  const strengthEntries=[
    buildFuzzyCatalogEntry({id:'500',name:'Paracetamol 500mg',dosageForm:'tablet',strengthText:'500mg',manufacturer:'DHG'}),
    buildFuzzyCatalogEntry({id:'650',name:'Paracetamol 650mg',dosageForm:'tablet',strengthText:'650mg',manufacturer:'DHG'})
  ];
  assert.equal(rankFuzzyCatalogEntries('Paracetmol',strengthEntries,{strength:'500'}).length,1);
  assert.equal(rankFuzzyCatalogEntries('Paracetmol',strengthEntries,{strength:'650'})[0]?.id,'650');
});

test('UT-CATALOG-GROUP-004 | Return grouped DB rows and facets without expanding variants in Node', async () => {
  const holder=globalThis as typeof globalThis & {smartPrescriptionBackendPrisma?:unknown};
  const previous=holder.smartPrescriptionBackendPrisma;
  const calls:Array<{sql:string;values:unknown[]}>= [];
  const group={
    groupKey:'paracetamol',
    displayName:'Paracetamol',
    activeIngredients:['Paracetamol'],
    strengths:['325mg','500mg','650mg'],
    dosageForms:['Tablet'],
    variantCount:4,
    sampleManufacturers:['DHG','Imexpharm'],
    representativeDrugId:'drug-a'
  };
  holder.smartPrescriptionBackendPrisma={
    dataVersion:{findFirst:async()=>({id:'version-a',version:'v1',status:'PUBLISHED'})},
    $queryRaw:(query:any)=>{
      calls.push({sql:typeof query.sql==='string'?query.sql:String(query),values:Array.isArray(query.values)?query.values:[]});
      if(calls.length===1) return Promise.resolve([group]);
      if(calls.length===2) return Promise.resolve([{count:BigInt(1)}]);
      if(calls.length===3) return Promise.resolve([{value:'Tablet',count:4}]);
      return Promise.resolve([{value:'DHG',count:2}]);
    }
  };
  try {
    const result=await searchDrugs(new URLSearchParams('q=para&grouped=1&manufacturer=DHG&strength=500mg'));
    assert.ok('totalGroups' in result);
    assert.equal(result.totalGroups,1);
    assert.deepEqual(result.items[0],group);
    assert.deepEqual(result.facets.dosageForms,[{value:'Tablet',count:4}]);
    assert.equal(calls.length,4);
    assert.ok(calls[0].values.includes('dhg'));
    assert.ok(calls[0].values.includes('500mg'));
    assert.ok(calls[0].values.includes('version-a'));
    assert.ok(String(calls[0].sql).includes('all_group_popularity'));
    assert.ok(String(calls[0].sql).includes('ranked_groups'));
    assert.ok(String(calls[0].sql).includes('g."relevanceRank" ASC,g."variantCount" DESC,g."groupKey" ASC'));
  } finally {
    if(previous===undefined) delete holder.smartPrescriptionBackendPrisma;
    else holder.smartPrescriptionBackendPrisma=previous;
  }
});

test('UT-CATALOG-GROUP-004A | Share group relevance and popularity ordering with flat search', async () => {
  const holder=globalThis as typeof globalThis & {smartPrescriptionBackendPrisma?:unknown};
  const previous=holder.smartPrescriptionBackendPrisma;
  let mode:'grouped'|'flat'='grouped';
  let callIndex=0;
  const groupedSql:string[]=[];
  const flatSql:string[]=[];
  const group={groupKey:'paracetamol',displayName:'Paracetamol',activeIngredients:['Paracetamol'],strengths:['325mg','500mg','650mg'],dosageForms:['Tablet'],variantCount:6,sampleManufacturers:['DHG'],representativeDrugId:'drug-a'};
  const row={id:'drug-a',code:'A',name:'Paracetamol 500mg',registrationNumber:'VN-1',strengthText:'500mg',dosageForm:'Tablet',manufacturer:'DHG',country:'VN',ingredientTextRaw:'Paracetamol',ingredientMappingStatus:'UNMAPPED',isExpired:false,isWithdrawn:false};
  holder.smartPrescriptionBackendPrisma={
    dataVersion:{findFirst:async()=>({id:'version-a',version:'v1',status:'PUBLISHED'})},
    $queryRaw:(query:any)=>{
      const querySql=typeof query.sql==='string'?query.sql:String(query);
      const calls=mode==='grouped'?groupedSql:flatSql;
      calls.push(querySql);
      const index=callIndex++;
      if(mode==='grouped') {
        if(index===0) return Promise.resolve([group]);
        if(index===1) return Promise.resolve([{count:BigInt(1)}]);
        if(index===2) return Promise.resolve([{value:'Tablet',count:6}]);
        return Promise.resolve([{value:'DHG',count:6}]);
      }
      return index===0?Promise.resolve([row]):Promise.resolve([{count:BigInt(6)}]);
    }
  };
  try {
    const groupedResult=await searchDrugs(new URLSearchParams('q=para&grouped=1'));
    assert.ok('totalGroups' in groupedResult);
    assert.equal(groupedResult.items[0]?.displayName,'Paracetamol');
    mode='flat';
    callIndex=0;
    const flatResult=await searchDrugs(new URLSearchParams('q=para'));
    assert.equal('totalGroups' in flatResult,false);
    if(!('totalGroups' in flatResult)) assert.equal(flatResult.items[0]?.id,'drug-a');
    assert.ok(groupedSql[0]?.includes('ranked_groups'));
    assert.ok(flatSql[0]?.includes('ranked_groups'));
    assert.ok(groupedSql[0]?.includes('min(m."relevanceRank")::int AS "relevanceRank"'));
    assert.ok(groupedSql[0]?.includes('g."relevanceRank" ASC,g."variantCount" DESC,g."groupKey" ASC'));
    assert.ok(groupedSql[0]?.includes('CASE WHEN'));
    assert.ok(flatSql[0]?.includes('ORDER BY r."relevanceRank" ASC,popularity.popularity DESC,m."groupKey" ASC,m.name ASC,m.id ASC'));
    assert.ok(groupedSql[0]?.includes('ORDER BY g."relevanceRank" ASC,g."variantCount" DESC,g."groupKey" ASC'));
    assert.ok(groupedSql[0]?.includes('all_group_popularity'));
    assert.ok(flatSql[0]?.includes('all_group_popularity'));
  } finally {
    if(previous===undefined) delete holder.smartPrescriptionBackendPrisma;
    else holder.smartPrescriptionBackendPrisma=previous;
  }
});

test('UT-CATALOG-GROUP-005 | Return paged variants with manufacturer and strength filters', async () => {
  const holder=globalThis as typeof globalThis & {smartPrescriptionBackendPrisma?:unknown};
  const previous=holder.smartPrescriptionBackendPrisma;
  const calls:Array<{sql:string;values:unknown[]}>= [];
  const variant={id:'drug-a',code:'A',name:'Paracetamol 500mg',registrationNumber:'VN-1',strengthText:'500mg',dosageForm:'Tablet',manufacturer:'DHG',country:'VN',ingredientTextRaw:'Paracetamol',ingredientMappingStatus:'UNMAPPED',isExpired:false,isWithdrawn:false};
  holder.smartPrescriptionBackendPrisma={
    dataVersion:{findFirst:async()=>({id:'version-a',version:'v1',status:'PUBLISHED'})},
    $queryRaw:(query:any)=>{
      calls.push({sql:typeof query.sql==='string'?query.sql:String(query),values:Array.isArray(query.values)?query.values:[]});
      return calls.length===1?Promise.resolve([variant,{...variant,id:'drug-b',name:'Paracetamol 325mg',registrationNumber:'VN-2',strengthText:'325mg'},{...variant,id:'drug-c',name:'Paracetamol 650',registrationNumber:'VN-3',strengthText:'650mg'}]):Promise.resolve([{count:BigInt(3)}]);
    }
  };
  try {
    const result=await listDrugGroupVariants(new URLSearchParams('groupKey=Paracetamol&manufacturer=DHG'));
    assert.equal(result.groupKey,'paracetamol');
    assert.equal(result.pagination.total,3);
    assert.equal(result.items.length,3);
    assert.equal(result.items[0]?.manufacturer,'DHG');
    assert.ok(calls[0].values.includes('dhg'));
    assert.ok(calls[0].values.includes('paracetamol'));
    assert.ok(String(calls[0].sql).includes('regexp_replace'));
  } finally {
    if(previous===undefined) delete holder.smartPrescriptionBackendPrisma;
    else holder.smartPrescriptionBackendPrisma=previous;
  }
});
