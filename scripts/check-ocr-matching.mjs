import {readFile,mkdir,writeFile,readdir} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const root=path.resolve('data/evaluation/results');
const json=async(dir,name)=>JSON.parse(await readFile(path.join(root,dir,name+'.json'),'utf8'));
const norm=s=>s.normalize('NFC').toLowerCase().trim().replace(/\s+/g,' ');
const pct=(n,d)=>d?+(100*n/d).toFixed(2):null;
let stage='DATASET';
async function run(){
 const dir=process.argv[2]??(await readdir(root)).filter(d=>/^matching_v541_/.test(d)).sort().pop();
 assert.ok(dir && /^matching_v541_[\dTZ-]+$/.test(dir));
 const dataset=await json(dir,'matching_dataset'), baseline=await json(dir,'matching_summary');
 const rows=dataset.filter(r=>!r.collision);
 assert.ok(rows.length>0 && rows.length<=10000 && dataset.length===baseline.testCases);
 stage='LOAD_BACKEND';
 const api=await import('../src/lib/backend/ocr.ts');
 const extract=api.extract??api.default?.extract;
 assert.equal(typeof extract,'function');
 const totals=new Map(), timings=[];
 let empty=0, safety=0;
 for(const [i,r] of rows.entries()){
  stage='QUERY_'+(i+1);
  assert.ok(typeof r.query==='string' && !/[\r\n]/.test(r.query));
  const start=performance.now();
  const result=await extract('1. '+r.query,'synthetic-evaluation');
  timings.push(performance.now()-start);
  stage='CATALOG_VERSION';
  assert.ok(result.version!=null && result.version===baseline.catalogVersion);
  stage='REVIEW_GUARD';
  for(const item of result.items){
   assert.ok(item.matchStatus==='UNMATCHED' && item.isConfirmed===false && item.drugId==null);
   assert.ok(item.fieldConfidence==null||Object.values(item.fieldConfidence).every(v=>v===null));
   safety++;
  }
  assert.ok(result.suggestions.length<=1);
  const s=result.suggestions[0];
  if(!s)empty++;
  else assert.ok(s.requiresReview===true && Array.isArray(s.reviewAlternatives));
  const main=(s?.candidates??[]).map(c=>norm(c.name));
  const extra=(s?.reviewAlternatives??[]).map(c=>{
   assert.ok(c.requiresReview===true && c.isConfirmed===false);
   return norm(c.name);
  });
  for(const group of ['ALL',r.group]){
   const t=totals.get(group)??{group,positive:0,negative:0,first:0,top3:0,reviewOnlyHits:0,reviewRows:0,rejected:0,reviewOnUnknown:0};
   if(extra.length)t.reviewRows++;
   if(r.expectedKey===null){
    t.negative++;
    if(!main.length)t.rejected++;
    if(extra.length)t.reviewOnUnknown++;
   }else{
    t.positive++;
    if(main[0]===r.expectedKey)t.first++;
    if(main.slice(0,3).includes(r.expectedKey))t.top3++;
    if(!main.includes(r.expectedKey)&&extra.includes(r.expectedKey))t.reviewOnlyHits++;
   }
   totals.set(group,t);
  }
  if((i+1)%100===0)console.log(i+1,'/',rows.length);
 }
 const scores=[...totals.values()].map(t=>({...t,top1Pct:pct(t.first,t.positive),top3Pct:pct(t.top3,t.positive)}));
 const summary={dataset:dir,catalogVersion:baseline.catalogVersion,queries:rows.length,skippedCollisions:dataset.length-rows.length,
  noParsedLine:empty,draftsChecked:safety,averageMs:+(timings.reduce((a,b)=>a+b,0)/rows.length).toFixed(2),
  p95Ms:+timings.sort((a,b)=>a-b)[Math.ceil(.95*rows.length)-1].toFixed(2),scores};
 stage='WRITE_REPORT';
 const output=path.join(root,'ocr_matching_'+new Date().toISOString().replace(/[:.]/g,'-'));
 await mkdir(output);
 await writeFile(path.join(output,'summary.json'),JSON.stringify(summary,null,2),{flag:'wx'});
 console.table(scores.map(({group,top1Pct,top3Pct,reviewRows,reviewOnlyHits})=>({group,top1Pct,top3Pct,reviewRows,reviewOnlyHits})));
 console.log('SUMMARY',JSON.stringify({...summary,scores:scores[0]}));
 console.log('RESULT DIRECTORY',output);
}
run().catch(e=>{console.error('CHECK FAILED',stage,/^[A-Z0-9_]+$/.test(e?.code)?e.code:'');process.exitCode=1});
