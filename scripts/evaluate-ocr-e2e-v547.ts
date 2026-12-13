import fs from 'node:fs';
import path from 'node:path';

type Quality = { id:string; condition:string; accepted:boolean; expectedAccepted:boolean; matchesExpectation:boolean; reasons:string[]; processingMs:number };
type Parser = { id:string; method:string; condition:string; qualityAccepted:boolean; executionSuccessful:boolean; emptyPrediction:boolean; expectedRows:number; predictedRows:number; tp:number; fp:number; fn:number; reviewRows:number; unexpectedFieldValues:number; exactDocument:boolean; ocrProcessingMs:number; qualityProcessingMs:number; parserProcessingMs:number };
const root=path.resolve('data/evaluation/results');
function read<T>(file:string):T { return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')) as T; }
function latest(prefix:string):string { const name=fs.readdirSync(root,{withFileTypes:true}).filter(x=>x.isDirectory()&&x.name.startsWith(prefix)).map(x=>x.name).sort().pop(); if(!name) throw Error('Missing '+prefix); return name; }
function check(ok:unknown,message:string):asserts ok { if(!ok) throw Error(message); }
function csv(rows:Record<string,unknown>[]):string { if(!rows.length)return ''; const keys=Object.keys(rows[0]); const cell=(v:unknown)=>'"'+String(v??'').replace(/"/g,'""')+'"'; return [keys.map(cell).join(','),...rows.map(r=>keys.map(k=>cell(r[k])).join(','))].join('\n')+'\n'; }
function main(){
 const parserSource=latest('ocr_parser_v547_');
 const ps=read<{sourceQualityBenchmark:string;sourceOcrBenchmark:string}>(path.join(root,parserSource,'parser_summary.json'));
 const qualitySource=ps.sourceQualityBenchmark;
 check(/^ocr_quality_v547_[\w-]+$/.test(qualitySource),'Invalid quality source');
 const q=read<Quality[]>(path.join(root,qualitySource,'quality_details.json'));
 const p=read<Parser[]>(path.join(root,parserSource,'parser_details.json')).filter(x=>x.method==='ADAPTIVE_V534');
 const manifest=read<{id:string;condition:string;expectedDrugNames:string[]}[]>(path.resolve('data/evaluation/ocr/manifest.json'));
 check(Array.isArray(q)&&q.length===manifest.length&&p.length===manifest.length,'Incomplete source coverage');
 const qm=new Map(q.map(x=>[x.id,x])); const pm=new Map(p.map(x=>[x.id,x]));
 check(qm.size===q.length&&pm.size===p.length&&new Set(manifest.map(x=>x.id)).size===manifest.length,'Duplicate IDs');
 const rows=manifest.map(m=>{
  const a=qm.get(m.id), b=pm.get(m.id); check(a&&b,'Missing ID '+m.id);
  check(a.condition===m.condition&&b.condition===m.condition&&a.accepted===b.qualityAccepted,'Source mismatch '+m.id);
  check(b.expectedRows===m.expectedDrugNames.length&&b.tp+b.fn===b.expectedRows&&b.tp+b.fp===b.predictedRows,'Count mismatch '+m.id);
  check([a.processingMs,b.ocrProcessingMs,b.parserProcessingMs].every(x=>Number.isFinite(x)&&x>=0),'Invalid timing '+m.id);
  const expectedAccepted=m.condition!=='low_resolution';
  const qualityCorrect=a.accepted===expectedAccepted&&a.expectedAccepted===expectedAccepted&&a.matchesExpectation===true;
  const parserCorrect=b.executionSuccessful&&!b.emptyPrediction&&b.exactDocument&&b.fp===0&&b.fn===0&&b.reviewRows===b.predictedRows&&b.unexpectedFieldValues===0;
  const passed=qualityCorrect&&(a.accepted?parserCorrect:true);
  return {id:m.id,condition:m.condition,accepted:a.accepted,expectedAccepted,qualityCorrect,passed,status:a.accepted?(passed?'ACCEPTED_PASS':'ACCEPTED_FAIL'):(passed?'REJECTED_AS_EXPECTED':'REJECTED_FAIL'),reasons:a.reasons.join('|'),tp:a.accepted?b.tp:0,fp:a.accepted?b.fp:0,fn:a.accepted?b.fn:0,predictedRows:a.accepted?b.predictedRows:0,reviewRows:a.accepted?b.reviewRows:0,unexpectedFields:a.accepted?b.unexpectedFieldValues:0,estimatedStageMs:a.processingMs+(a.accepted?b.ocrProcessingMs+b.parserProcessingMs:0)};
 });
 const pct=(a:number,b:number)=>b?Number((100*a/b).toFixed(4)):null;
 function summarize(condition:string,items:typeof rows){const accepted=items.filter(x=>x.accepted);const sum=(key:'tp'|'fp'|'fn'|'predictedRows'|'reviewRows'|'unexpectedFields')=>accepted.reduce((s,x)=>s+x[key],0);const tp=sum('tp'),fp=sum('fp'),fn=sum('fn');const times=items.map(x=>x.estimatedStageMs).sort((a,b)=>a-b);return {condition,total:items.length,accepted:accepted.length,rejected:items.length-accepted.length,passed:items.filter(x=>x.passed).length,policyOutcomeRate:pct(items.filter(x=>x.passed).length,items.length),tp,fp,fn,precision:pct(tp,tp+fp),recall:pct(tp,tp+fn),f1:pct(2*tp,2*tp+fp+fn),reviewCoverage:pct(sum('reviewRows'),sum('predictedRows')),unexpectedFields:sum('unexpectedFields'),estimatedAverageStageMs:times.length?times.reduce((s,x)=>s+x,0)/times.length:null,estimatedP95StageMs:times.length?times[Math.ceil(times.length*.95)-1]:null};}
 const summary=[summarize('ALL',rows),...Array.from(new Set(rows.map(x=>x.condition))).map(c=>summarize(c,rows.filter(x=>x.condition===c)))];
 const failures=rows.filter(x=>!x.passed);
 const out=path.join(root,'ocr_e2e_v547_'+new Date().toISOString().replace(/[:.]/g,'-'));fs.mkdirSync(out,{recursive:true});
 const write=(name:string,data:unknown)=>fs.writeFileSync(path.join(out,name),JSON.stringify(data,null,2)+'\n');
 write('e2e_details.json',rows);write('e2e_summary.json',{version:'V547',mode:'OFFLINE_REPLAY',datasetType:'SYNTHETIC',parserSource,qualitySource,ocrSource:ps.sourceOcrBenchmark,timingNote:'Sum of separately measured stage durations; not live API latency',summary});write('e2e_failures.json',failures);
 fs.writeFileSync(path.join(out,'e2e_details.csv'),csv(rows));fs.writeFileSync(path.join(out,'e2e_summary.csv'),csv(summary));
 console.table(summary);console.log('FAILED IMAGES:',failures.length);console.log('RESULT DIRECTORY:',out);process.exitCode=failures.length?1:0;
}
try {main();} catch(error){console.error('BENCHMARK FAILED:',error);process.exitCode=1;}