import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import path from 'node:path';
const normalize=(s:string)=>s.normalize('NFC').trim().toLowerCase().replace(/\s+/g,' ');
type Sample={id:string;category:string;query:string;attribute:string|null;expectedIds:string[];requiresReview:boolean;synthetic:boolean};
const catalog=Array.from({length:40},(_,i)=>({id:`SYN-H-${i+1}`,name:`Fict${String(i+1).padStart(2,'0')}vex`,nameNormalized:`fict${String(i+1).padStart(2,'0')}vex`,aliases:[`Fixture H ${i+1}`],attribute:'TYPE-A',isActive:true,dataVersionId:'SYNTHETIC-V548-HARD'}));
const samples:Sample[]=[];
function add(category:string,query:string,expectedIds:string[],attribute:string|null=null){samples.push({id:`HARD-${String(samples.length+1).padStart(3,'0')}`,category,query,attribute,expectedIds,requiresReview:true,synthetic:true});}
for(const c of catalog){
 add('exact_control',c.name,[c.id]);
 add('alias_control',c.aliases[0],[c.id]);
 add('near_unknown',c.name+'q',[]);
 add('near_unknown_two',c.name+'jq',[]);
 add('attribute_conflict',c.name,[],'TYPE-Z');
}
const key=(s:Sample)=>JSON.stringify([normalize(s.query),s.attribute===null?null:normalize(s.attribute)]);
const old=new Set<string>();
for(const folder of ['matching','matching-independent']){
 const rows=JSON.parse(readFileSync(`data/evaluation/${folder}/manifest.json`,'utf8').replace(/^\uFEFF/,'')) as Sample[];
 rows.forEach(s=>old.add(key(s)));
}
assert.equal(samples.length,200);assert.equal(new Set(samples.map(key)).size,200);assert.ok(samples.every(s=>!old.has(key(s))));
const dir=path.resolve('data/evaluation/matching-hard-negative');mkdirSync(dir,{recursive:true});
for(const [file,value] of Object.entries({'catalog.json':catalog,'manifest.json':samples,'summary.json':{synthetic:true,totalSamples:200,catalogRecords:40,unknownSamples:120,knownSamples:80,originalOverlap:0}}))writeFileSync(path.join(dir,file),JSON.stringify(value,null,2),'utf8');
console.log('Catalog records:',catalog.length);console.log('Samples:',samples.length);console.log('HARD NEGATIVE DATASET AUDIT: PASS');
