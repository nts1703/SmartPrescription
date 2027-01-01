import pg from 'pg';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const dir=path.join(root,'data','import_catalog_v1');
const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8'));
const mappingStage=manifest.stages.find(stage=>stage.name==='mapping');
const interactionStage=manifest.stages.find(stage=>stage.name==='interaction');
if(!mappingStage||!interactionStage)throw Error('Prepare the catalog with mapping and sourceSeverity stages first.');
if(!process.argv.includes('--apply'))throw Error('Explicit --apply required.');
if(!process.env.DATABASE_URL)throw Error('DATABASE_URL missing.');

const databaseUrl=new URL(process.env.DATABASE_URL);
databaseUrl.searchParams.delete('uselibpqcompat');
databaseUrl.searchParams.set('sslmode','verify-full');
const client=new pg.Client({connectionString:databaseUrl.toString(),connectionTimeoutMillis:30000,application_name:'smartprescription_interaction_catalog_sync'});
const hashFile=async file=>{
  const hash=crypto.createHash('sha256');
  for await(const chunk of fs.createReadStream(file))hash.update(chunk);
  return hash.digest('hex');
};
async function rows(stage){
  const file=path.join(dir,stage.file);
  if(await hashFile(file)!==stage.sha256)throw Error(`Prepared file checksum mismatch: ${stage.file}`);
  const output=[];
  const input=readline.createInterface({input:fs.createReadStream(file),crlfDelay:Infinity});
  for await(const line of input)output.push(JSON.parse(line));
  if(output.length!==stage.count)throw Error(`Prepared row count mismatch: ${stage.name}`);
  return output;
}

const mappings=await rows(mappingStage);
const interactions=await rows(interactionStage);
await client.connect();
try{
  await client.query('BEGIN');
  await client.query("SET LOCAL statement_timeout='120s'");
  await client.query("SET LOCAL lock_timeout='15s'");
  await client.query('SELECT pg_advisory_xact_lock(721762, 20261129)');

  const version=await client.query(
    'SELECT id,status FROM public.data_versions WHERE id=$1 FOR UPDATE',
    [manifest.versionId]
  );
  if(version.rowCount!==1)throw Error(`Catalog version not found: ${manifest.versionId}`);
  if(!['DRAFT','IN_REVIEW','PUBLISHED'].includes(version.rows[0].status))throw Error('Catalog version is not available for metadata synchronization.');

  for(const row of mappings){
    if(row.dataVersionId!==manifest.versionId||row.reviewStatus!=='NEEDS_REVIEW')throw Error(`Unsafe mapping row: ${row.id}`);
  }
  let mappingInserted=0;
  let mappingUpdated=0;
  const mappingBatchSize=500;
  for(let offset=0;offset<mappings.length;offset+=mappingBatchSize){
    const batch=mappings.slice(offset,offset+mappingBatchSize).map(row=>({
      id:row.id,sourceIngredientId:row.sourceIngredientId,targetIngredientId:row.targetIngredientId,
      dataVersionId:row.dataVersionId,matchMethod:row.matchMethod,matchScore:row.matchScore,
      sourceLocator:row.sourceLocator,reviewNote:row.reviewNote
    }));
    const result=await client.query(`
      INSERT INTO public.ingredient_mappings
        (id,"sourceIngredientId","targetIngredientId","dataVersionId","matchMethod","matchScore","reviewStatus","sourceLocator","reviewNote","updatedAt")
      SELECT r.id,r."sourceIngredientId",r."targetIngredientId",r."dataVersionId",r."matchMethod",r."matchScore",
        'NEEDS_REVIEW'::public."ClinicalReviewStatus",r."sourceLocator",r."reviewNote",now()
      FROM jsonb_to_recordset($1::jsonb) AS r(
        id text,"sourceIngredientId" text,"targetIngredientId" text,"dataVersionId" text,
        "matchMethod" text,"matchScore" double precision,"sourceLocator" text,"reviewNote" text
      )
      ON CONFLICT ("sourceIngredientId","targetIngredientId","dataVersionId") DO UPDATE SET
        "matchMethod"=EXCLUDED."matchMethod",
        "matchScore"=COALESCE(EXCLUDED."matchScore",public.ingredient_mappings."matchScore"),
        "sourceLocator"=EXCLUDED."sourceLocator",
        "updatedAt"=now()
      WHERE public.ingredient_mappings."reviewStatus" NOT IN ('VERIFIED','REJECTED')
      RETURNING (xmax=0) AS inserted
    `,[JSON.stringify(batch)]);
    for(const row of result.rows){
      if(row.inserted)mappingInserted++;
      else mappingUpdated++;
    }
  }

  let severityUpdated=0;
  for(const row of interactions){
    if(row.dataVersionId!==manifest.versionId||typeof row.sourceSeverity!=='string')throw Error(`Unsafe interaction row: ${row.id}`);
  }
  const interactionBatchSize=1000;
  for(let offset=0;offset<interactions.length;offset+=interactionBatchSize){
    const batch=interactions.slice(offset,offset+interactionBatchSize).map(row=>({
      dataVersionId:row.dataVersionId,ingredientAId:row.ingredientAId,ingredientBId:row.ingredientBId,
      sourceLocator:row.sourceLocator,sourceSeverity:row.sourceSeverity
    }));
    const result=await client.query(`
      UPDATE public.drug_interactions AS interaction
      SET "sourceSeverity"=source."sourceSeverity","updatedAt"=now()
      FROM jsonb_to_recordset($1::jsonb) AS source(
        "dataVersionId" text,"ingredientAId" text,"ingredientBId" text,
        "sourceLocator" text,"sourceSeverity" text
      )
      WHERE interaction."dataVersionId"=source."dataVersionId"
        AND interaction."ingredientAId"=source."ingredientAId"
        AND interaction."ingredientBId"=source."ingredientBId"
        AND interaction."sourceLocator"=source."sourceLocator"
        AND interaction."reviewStatus" NOT IN ('VERIFIED','REJECTED')
        AND interaction."sourceSeverity" IS DISTINCT FROM source."sourceSeverity"
    `,[JSON.stringify(batch)]);
    severityUpdated+=result.rowCount??0;
  }

  await client.query('COMMIT');
  console.log(JSON.stringify({
    versionId:manifest.versionId,
    mappingsRead:mappings.length,
    mappingInserted,
    mappingUpdated,
    interactionsRead:interactions.length,
    severityUpdated,
    verifiedRowsPreserved:true,
    userRowsDeleted:0
  },null,2));
}catch(error){
  await client.query('ROLLBACK');
  throw error;
}finally{
  await client.end();
}
