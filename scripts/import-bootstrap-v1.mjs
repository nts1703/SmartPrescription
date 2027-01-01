import {bootstrapUrl} from './bootstrap-target.mjs';
import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir=path.join(root,'data','import_catalog_v1');
const reports=path.join(root,'data','reports');
const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8'));
const {version,versionId:vid,prefix,davSourceId:dav,ddSourceId:dd,fingerprint,stages}=manifest;
const LIMIT=Number(process.env.CATALOG_MAX_MIB || 300)*1024*1024;
const BATCH=Number(process.env.CATALOG_BATCH_SIZE || 1000);
if(!Number.isSafeInteger(LIMIT)||LIMIT<32*1024*1024||!Number.isSafeInteger(BATCH)||BATCH<1||BATCH>2000) throw Error('Invalid CATALOG_MAX_MIB or CATALOG_BATCH_SIZE');
if(!process.argv.includes('--apply')) throw Error('Explicit --apply required');
if(!process.env.DATABASE_URL) throw Error('DATABASE_URL missing');
const url=bootstrapUrl(); url.searchParams.delete('uselibpqcompat'); url.searchParams.set('sslmode','verify-full');
const client=new pg.Client({connectionString:url.toString(),connectionTimeoutMillis:30000,application_name:'smartprescription_catalog_import'});
const allowed={dav_ing:'active_ingredients',dd_ing:'active_ingredients',drug:'drugs',link:'drug_ingredients',alias:'active_ingredient_aliases',mapping:'ingredient_mappings',interaction:'drug_interactions',document:'drug_documents'};
const timestamps=new Set(['active_ingredients','drugs','active_ingredient_aliases','ingredient_mappings','drug_interactions','drug_documents']);
const expectedOrder=Object.keys(allowed);
const quote=s=>{if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(s))throw Error('Invalid identifier '+s);return '"'+s+'"';};
const q=(s,p=[])=>client.query(s,p);
let active=null, offset=0;
const report={version,fingerprint,startedAt:new Date().toISOString(),stages:[],clinicalVerified:false,published:false};
fs.mkdirSync(reports,{recursive:true});
const reportPath=path.join(reports,'bootstrap_catalog_import_report.json');
function save(){fs.writeFileSync(reportPath,JSON.stringify(report,null,2),'utf8');}
async function hashFile(p){const hash=crypto.createHash('sha256');for await(const chunk of fs.createReadStream(p))hash.update(chunk);return hash.digest('hex');}
async function size(){const r=await q('SELECT pg_database_size(current_database()) AS bytes');return Number(r.rows[0].bytes);}
async function guard(){const n=await size();if(n>LIMIT)throw Error(`Database size ${(n/1048576).toFixed(2)} MiB exceeds local guard ${LIMIT/1048576} MiB`);return n;}
async function tx(fn){await q('BEGIN');try{await q("SET LOCAL statement_timeout = '120s'");await q("SET LOCAL lock_timeout = '15s'");await q('SELECT pg_advisory_xact_lock(721762, 20261129)');const out=await fn();await q('COMMIT');return out;}catch(e){try{await q('ROLLBACK');}catch{}throw e;}}
const bid=s=>prefix+'batch_'+s.name;
async function assertDraft(){const r=await q('SELECT status, "isCurrent", description FROM public.data_versions WHERE id=$1',[vid]);if(r.rowCount!==1||r.rows[0].status!=='DRAFT'||r.rows[0].isCurrent||r.rows[0].description!==description)throw Error('Version missing, changed, or not a matching draft');}
const description='Research-only unverified DAV/DDInter snapshot; manifest '+fingerprint;
async function preflight(){
  if(stages.map(s=>s.name).join(',')!==expectedOrder.join(',')||prefix!=='sp26v1_'||vid!==prefix+'version'||dav!==prefix+'source_dav'||dd!==prefix+'source_ddinter'||version!=='smartprescription-catalog-20261129-draft-v1')throw Error('Unexpected manifest identity or stages');
  const tables=await q(`SELECT table_name,column_name,is_nullable,column_default FROM information_schema.columns WHERE table_schema='public'`);
  for(const s of stages){
    if(s.table!==allowed[s.name]||s.file!==s.name+'.jsonl'||!Number.isSafeInteger(s.count)||s.count<1||new Set(s.columns).size!==s.columns.length||!s.columns.includes('id'))throw Error('Invalid stage '+s.name);
    if(s.sourceId!==(['dd_ing','interaction'].includes(s.name)?dd:dav))throw Error('Invalid source '+s.name);
    const p=path.join(dir,s.file);
    if(await hashFile(p)!==s.sha256)throw Error('Prepared file checksum mismatch: '+s.file);
    const actual=tables.rows.filter(r=>r.table_name===s.table);
    for(const c of s.columns){quote(c);if(!actual.some(r=>r.column_name===c))throw Error('Missing database column '+s.table+'.'+c);}
    const supplied=new Set(s.columns);if(timestamps.has(s.table))supplied.add('updatedAt');
    for(const c of actual)if(c.is_nullable==='NO'&&c.column_default===null&&!supplied.has(c.column_name))throw Error('Missing required database column '+s.table+'.'+c.column_name);
    let n=0;const rl=readline.createInterface({input:fs.createReadStream(p),crlfDelay:Infinity});
    for await(const line of rl){const r=JSON.parse(line);if(typeof r.id!=='string'||!r.id.startsWith(prefix+s.name+'_')||Object.keys(r).length!==s.columns.length||!s.columns.every(c=>Object.hasOwn(r,c)))throw Error('Malformed staged row '+s.name+' line '+(n+1));n++;}
    if(n!==s.count)throw Error('Stage line count mismatch '+s.name);
  }
  const r=await q('SELECT current_database() AS name, current_schema() AS schema');
  if(r.rows[0].name!=='bootstrap_v2'||r.rows[0].schema!=='public')throw Error('Unexpected target database/schema');
  const mig=await q('SELECT migration_name FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL');
  if(mig.rows.some(r=>r.migration_name==='0003_interaction_safety')){
    throw Error('Legacy V1 importer is disabled after migration 0003. Do not re-import historical catalog.');
  }

  for(const m of ['0001_initial','0002_extend_drug_catalog'])if(!mig.rows.some(r=>r.migration_name===m))throw Error('Missing migration '+m);
  report.databaseBytesBefore=await guard();
}
async function bootstrap(){await tx(async()=>{
  const existing=await q('SELECT id,status,"isCurrent",description FROM public.data_versions WHERE id=$1 OR version=$2',[vid,version]);
  if(existing.rowCount){await assertDraft();}else{
    await q(`INSERT INTO public.data_versions (id,version,description,status,"isCurrent","updatedAt") VALUES ($1,$2,$3,'DRAFT',false,now())`,[vid,version,description]);
  }
  await q(`INSERT INTO public.data_sources (id,name,publisher,"sourceType",url,citation,edition,license,"accessedAt") VALUES
    ($1,'DAV - Vietnam drug registration records','Cuc Quan ly Duoc','REGULATORY_REGISTRY','https://dichvucong.dav.gov.vn/congbothuoc/index','DAV public drug registration records; original registration data, not current authorization proof','Downloaded 2026-11-29',NULL,'2026-11-29'),
    ($2,'DDInter - downloaded interaction CSVs',NULL,'INTERACTION_DATABASE','https://ddinter2.scbdd.com/download/','DDInter downloaded eight CSVs; exact dataset edition not independently verified','Eight CSV snapshot downloaded 2026-11-29','CC BY-NC-SA 4.0; https://ddinter2.scbdd.com/terms/','2026-11-29') ON CONFLICT (id) DO NOTHING`,[dav,dd]);
  for(const s of stages){
    await q(`INSERT INTO public.data_import_batches (id,"sourceId","dataVersionId",name,status,"sourceFile","sourceChecksum","totalRecords","reviewRecords","updatedAt") VALUES ($1,$2,$3,$4,'PENDING',$5,$6,$7,$8,now()) ON CONFLICT (id) DO NOTHING`,[bid(s),s.sourceId,vid,s.name,s.file,s.sha256,s.count,s.reviewRecords]);
    const r=await q('SELECT "sourceChecksum","totalRecords","dataVersionId","sourceId" FROM public.data_import_batches WHERE id=$1',[bid(s)]);
    if(r.rowCount!==1||r.rows[0].sourceChecksum!==s.sha256||r.rows[0].totalRecords!==s.count||r.rows[0].dataVersionId!==vid||r.rows[0].sourceId!==s.sourceId)throw Error('Existing checkpoint does not match prepared data: '+s.name);
  }
});}
async function stageCount(s){const p=prefix+s.name+'_';const r=await q(`SELECT count(*)::int AS n FROM public.${quote(s.table)} WHERE left(id,length($1))=$1`,[p]);return r.rows[0].n;}
async function runStage(s){
  active=s;offset=0;
  let state=await tx(async()=>{await assertDraft();const r=await q('SELECT * FROM public.data_import_batches WHERE id=$1 FOR UPDATE',[bid(s)]);const b=r.rows[0];if(!b||b.sourceChecksum!==s.sha256)throw Error('Missing or changed checkpoint');if(b.processedRecords<0||b.processedRecords>s.count||await stageCount(s)!==b.processedRecords)throw Error('Checkpoint row count mismatch: '+s.name);if(b.status!=='COMPLETED')await q(`UPDATE public.data_import_batches SET status='PROCESSING',"startedAt"=coalesce("startedAt",now()),"errorMessage"=NULL,"errorSummary"=NULL,"updatedAt"=now() WHERE id=$1`,[bid(s)]);return b;});
  offset=state.processedRecords;
  if(state.status==='COMPLETED'){if(offset!==s.count)throw Error('Invalid completed checkpoint');console.log(`${s.name}: already complete (${offset})`);report.stages.push({name:s.name,count:offset,status:'COMPLETED'});save();active=null;return;}
  console.log(`${s.name}: resume ${offset}/${s.count}`);
  const table='public.'+quote(s.table);
  const cols=s.columns.map(quote);const extra=timestamps.has(s.table);
  const sql=`INSERT INTO ${table} (${cols.join(',')}${extra?',"updatedAt"':''}) SELECT ${cols.map(c=>'r.'+c).join(',')}${extra?',now()':''} FROM jsonb_populate_recordset(NULL::${table},$1::jsonb) AS r ON CONFLICT (id) DO NOTHING`;
  let buffer=[], lineNo=0;
  async function flush(){
    if(!buffer.length)return;
    const start=offset,end=start+buffer.length;
    await tx(async()=>{
      await assertDraft();
      const r=await q('SELECT "processedRecords",status,"sourceChecksum" FROM public.data_import_batches WHERE id=$1 FOR UPDATE',[bid(s)]);
      if(r.rows[0]?.processedRecords!==start||r.rows[0]?.status!=='PROCESSING'||r.rows[0]?.sourceChecksum!==s.sha256)throw Error('Checkpoint moved; stop concurrent import');
      const inserted=await q(sql,[JSON.stringify(buffer)]);
      // Expected checkpoint and rows are committed atomically. A conflict means external interference, not a silent skip.
      if(inserted.rowCount!==buffer.length)throw Error('Unexpected existing IDs in new batch');
      const bytes=await guard();
      await q(`UPDATE public.data_import_batches SET "processedRecords"=$2,"insertedRecords"=$2,checkpoint=$3::jsonb,"updatedAt"=now() WHERE id=$1`,[bid(s),end,JSON.stringify({offset:end,databaseBytes:bytes})]);
    });
    offset=end;buffer=[];
    if(offset===s.count||Math.floor(start/10000)!==Math.floor(end/10000))console.log(`${s.name}: ${offset}/${s.count}`);
  }
  const rl=readline.createInterface({input:fs.createReadStream(path.join(dir,s.file)),crlfDelay:Infinity});
  for await(const line of rl){lineNo++;if(lineNo<=offset)continue;buffer.push(JSON.parse(line));if(buffer.length>=BATCH)await flush();}
  await flush();
  await tx(async()=>{await assertDraft();if(offset!==s.count||await stageCount(s)!==s.count)throw Error('Final stage count mismatch');await q(`UPDATE public.data_import_batches SET status='COMPLETED',"completedAt"=now(),"updatedAt"=now() WHERE id=$1 AND "processedRecords"=$2`,[bid(s),s.count]);});
  report.stages.push({name:s.name,count:s.count,status:'COMPLETED',databaseBytes:await size()});save();active=null;
}
function safeError(e){return String(e.message||e).replace(/postgres(?:ql)?:\/\/[^\s]+/gi,'[REDACTED_DATABASE_URL]').replace(/password=[^\s&]+/gi,'password=[REDACTED]').slice(0,2000);}
try{
  await client.connect();console.log('Connected; checking manifest and schema');await preflight();await bootstrap();
  for(const s of stages)await runStage(s);
  await assertDraft();
  const audit=await q(`SELECT
    (SELECT count(*)::int FROM public.drugs WHERE "dataVersionId"=$1) AS drugs,
    (SELECT count(*)::int FROM public.active_ingredients WHERE "dataVersionId"=$1) AS ingredients,
    (SELECT count(*)::int FROM public.ingredient_mappings WHERE "dataVersionId"=$1) AS mappings,
    (SELECT count(*)::int FROM public.drug_interactions WHERE "dataVersionId"=$1) AS interactions,
    (SELECT count(*)::int FROM public.drug_ingredients l JOIN public.drugs d ON d.id=l."drugId" WHERE d."dataVersionId"=$1) AS links,
    (SELECT count(*)::int FROM public.active_ingredient_aliases a JOIN public.active_ingredients i ON i.id=a."ingredientId" WHERE i."dataVersionId"=$1 AND a."isVerified") AS verified_aliases,
    (SELECT count(*)::int FROM public.drug_ingredients l JOIN public.drugs d ON d.id=l."drugId" WHERE d."dataVersionId"=$1 AND l."mappingStatus"='VERIFIED') AS verified_links,
    (SELECT count(*)::int FROM public.drug_interactions WHERE "dataVersionId"=$1 AND "ingredientAId">="ingredientBId") AS invalid_pairs`,[vid]);
  const counts=audit.rows[0];
  if(counts.drugs!==stages.find(s=>s.name==='drug').count||counts.ingredients!==stages[0].count+stages[1].count||counts.mappings!==stages.find(s=>s.name==='mapping').count||counts.interactions!==stages.find(s=>s.name==='interaction').count||counts.links!==stages.find(s=>s.name==='link').count||counts.verified_aliases||counts.verified_links||counts.invalid_pairs)throw Error('Final audit mismatch');
  for(const s of stages)if(await stageCount(s)!==s.count)throw Error('Final stage count mismatch: '+s.name);
  const levels=await q('SELECT level,count(*)::int AS count FROM public.drug_interactions WHERE "dataVersionId"=$1 GROUP BY level ORDER BY level',[vid]);
  report.counts=counts;report.interactionLevels=levels.rows;report.databaseBytesAfter=await guard();report.status='COMPLETED';report.completedAt=new Date().toISOString();save();console.log(JSON.stringify(report,null,2));console.log('CATALOG IMPORT SUCCESSFUL (DRAFT ONLY)');
}catch(e){
  const message=safeError(e);report.status='FAILED';report.error={message,code:e.code||null,stage:active?.name||null,lastCommittedOffset:offset};
  if(active){try{await tx(async()=>{await q(`UPDATE public.data_import_batches SET status=CASE WHEN "processedRecords">0 THEN 'PARTIAL'::"DataImportStatus" ELSE 'FAILED'::"DataImportStatus" END,"errorMessage"=$2,"errorSummary"=$3::jsonb,"updatedAt"=now() WHERE id=$1 AND status='PROCESSING' AND "processedRecords"=$4`,[bid(active),message,JSON.stringify(report.error),offset]);});}catch{}}
  save();console.error('IMPORT FAILED:',JSON.stringify(report.error));process.exitCode=1;
}finally{try{await client.end();}catch{}}
