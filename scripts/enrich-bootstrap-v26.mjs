import {bootstrapUrl} from './bootstrap-target.mjs';
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import dotenv from 'dotenv';
import pg from 'pg';

const HOST =
  'ep-purple-voice-biakhr7y.c-5.ap-southeast-1.aws.neon.tech';

const VERSION = 'sp26v1_version';

const ROOT = 'data/reports/database_v2_6';

const APPLY = process.argv.includes('--apply');

function readRows(file, expected) {

  const buffer = fs.readFileSync(
    `${ROOT}/${file}`
  );

  const rows = buffer.toString('utf8')
    .split(/\r?\n/)
    .filter(line => line.trim())
    .map(line => JSON.parse(line));

  assert.equal(rows.length,expected);

  assert.equal(
    new Set(rows.map(r=>r.id)).size,
    rows.length,
    'Duplicate input IDs'
  );

  console.log('PASS: Input',file,rows.length);

  return {
    rows,
    sha256:crypto.createHash('sha256')
      .update(buffer)
      .digest('hex')
  };
}

function validDecimal(value) {

  return typeof value==='string' &&
    /^\d{1,8}(?:\.\d{1,6})?$/.test(value) &&
    Number(value)>0;
}

async function main() {

  const url=bootstrapUrl();

  assert.equal(
    url.hostname,
    HOST,
    'Unexpected test endpoint'
  );

  const originals=[];

  for(const file of ['.env','.env.local']){

    if(fs.existsSync(file)){

      originals.push(
        dotenv.parse(
          fs.readFileSync(file)
        ).DATABASE_URL
      );
    }
  }

  const configured=originals.filter(Boolean);

  assert.ok(configured.length>0);

  for(const original of configured){

    assert.notEqual(
      new URL(original).hostname
        .replace('-pooler.','.'),
      HOST
    );
  }

  url.searchParams.delete('uselibpqcompat');
  url.searchParams.set('sslmode','verify-full');

  const strengths=readRows(
    'normalized_strength_v26.jsonl',
    28416
  );

  const documents=readRows(
    'document_metadata_v26.jsonl',
    16799
  );

  const allowedUnits=new Set([
    'mg','g','mcg','kg','mL','L','IU'
  ]);

  const denominatorUnits=new Set([
    'mg','g','kg','mL','L'
  ]);

  for(const row of strengths.rows){

    assert.ok(row.id);
    assert.ok(row.drugId);
    assert.ok(row.ingredientId);

    assert.equal(
      row.reviewStatus,
      'NEEDS_REVIEW'
    );

    assert.equal(
      row.sourceFile,
      'drug_ingredient_candidates.csv'
    );

    assert.ok(validDecimal(row.strengthValue));

    assert.ok(
      allowedUnits.has(row.strengthUnit)
    );

    assert.ok(
      typeof row.sourceText==='string' &&
      row.sourceText.trim()
    );

    if(row.denominatorValue===null){

      assert.equal(row.denominatorUnit,null);

    }else{

      assert.ok(
        validDecimal(row.denominatorValue)
      );

      assert.ok(
        denominatorUnits.has(row.denominatorUnit)
      );
    }
  }

  for(const row of documents.rows){

    assert.ok(row.id);
    assert.ok(row.drugId);
    assert.ok(row.sourceLocator);

    assert.equal(
      row.sourceFile,
      'drug_documents.csv'
    );

    assert.ok(
      row.rawData &&
      typeof row.rawData==='object' &&
      !Array.isArray(row.rawData)
    );

    assert.equal(
      row.rawData.duongDanTep,
      row.sourceLocator
    );
  }

  console.log('PASS: All input records validated');

  const c=new pg.Client({
    connectionString:url.toString(),
    connectionTimeoutMillis:15000
  });

  const results=[];

  function check(name,condition,detail){

    results.push({
      name,
      passed:Boolean(condition),
      detail
    });

    console.log(
      `${condition?'PASS':'FAIL'} | ${name}`,
      detail??''
    );

    assert.ok(condition,name);
  }

  async function catalogCounts(){

    const r=await c.query(`
      SELECT
        (SELECT count(*)::int FROM drugs) AS drugs,
        (
          SELECT count(*)::int
          FROM active_ingredients
        ) AS ingredients,
        (
          SELECT count(*)::int
          FROM drug_ingredients
        ) AS links,
        (
          SELECT count(*)::int
          FROM drug_interactions
        ) AS interactions,
        (
          SELECT count(*)::int
          FROM ingredient_mappings
        ) AS mappings,
        (
          SELECT count(*)::int
          FROM drug_documents
        ) AS documents
    `);

    return r.rows[0];
  }

  async function loadStage(
    table,
    rows,
    sql
  ){

    const batchSize=2000;

    for(let i=0;i<rows.length;i+=batchSize){

      const batch=rows.slice(
        i,i+batchSize
      );

      const result=await c.query(
        sql,
        [JSON.stringify(batch)]
      );

      assert.equal(
        result.rowCount,
        batch.length
      );
    }

    console.log(
      'PASS: Loaded staging table',
      table,
      rows.length
    );
  }

  let committed=false;

  try{

    await c.connect();

    const identity=await c.query(
      'SELECT current_database() AS name'
    );

    assert.equal(
      identity.rows[0].name,
      'bootstrap_v2'
    );

    await c.query('BEGIN');

    await c.query(`
      SET LOCAL lock_timeout='15s'
    `);

    await c.query(`
      SET LOCAL statement_timeout='180s'
    `);

    // Keep the catalog stable during enrichment.

    await c.query(`
      LOCK TABLE public.data_versions
      IN SHARE MODE
    `);

    await c.query(`
      LOCK TABLE
        public.drugs,
        public.active_ingredients
      IN SHARE MODE
    `);

    await c.query(`
      LOCK TABLE
        public.drug_ingredients,
        public.drug_documents
      IN SHARE ROW EXCLUSIVE MODE
    `);

    const migrations=await c.query(`
      SELECT migration_name
      FROM public._prisma_migrations
      WHERE finished_at IS NOT NULL
        AND rolled_back_at IS NULL
      ORDER BY migration_name
    `);

    check(
      'DQ-001 | Correct database migration sequence',
      JSON.stringify(
        migrations.rows.map(r=>r.migration_name)
      )===JSON.stringify([
        '0001_initial',
        '0002_extend_drug_catalog',
        '0003_interaction_safety',
        '0004_ingredient_mapping_governance',
        '0005_guest_and_medication_context'
      ])
    );

    const version=await c.query(`
      SELECT status,"isCurrent"
      FROM public.data_versions
      WHERE id=$1
    `,[VERSION]);

    check(
      'DQ-002 | Catalog remains DRAFT',
      version.rows[0]?.status==='DRAFT' &&
      version.rows[0]?.isCurrent===false
    );

    const before=await catalogCounts();

    check(
      'DQ-003 | Original catalog counts',
      before.drugs===55030 &&
      before.ingredients===7619 &&
      before.links===59816 &&
      before.interactions===160235 &&
      before.mappings===706 &&
      before.documents===16799,
      before
    );

    // Temporary staging tables are removed
    // automatically when the transaction ends.

    await c.query(`
      CREATE TEMP TABLE stage_strength_v26 (
        id TEXT PRIMARY KEY,
        "drugId" TEXT NOT NULL,
        "ingredientId" TEXT NOT NULL,
        "strengthValue" NUMERIC(14,6) NOT NULL,
        "strengthUnit" TEXT NOT NULL,
        "denominatorValue" NUMERIC(14,6),
        "denominatorUnit" TEXT,
        "sourceText" TEXT NOT NULL
      ) ON COMMIT DROP
    `);

    await c.query(`
      CREATE TEMP TABLE stage_document_v26 (
        id TEXT PRIMARY KEY,
        "drugId" TEXT NOT NULL,
        "sourceLocator" TEXT NOT NULL,
        "rawData" JSONB NOT NULL
      ) ON COMMIT DROP
    `);

    await loadStage(
      'stage_strength_v26',
      strengths.rows,
      `
      INSERT INTO stage_strength_v26
      SELECT *
      FROM jsonb_to_recordset($1::jsonb)
      AS x(
        id TEXT,
        "drugId" TEXT,
        "ingredientId" TEXT,
        "strengthValue" NUMERIC(14,6),
        "strengthUnit" TEXT,
        "denominatorValue" NUMERIC(14,6),
        "denominatorUnit" TEXT,
        "sourceText" TEXT
      )
      `
    );

    await loadStage(
      'stage_document_v26',
      documents.rows,
      `
      INSERT INTO stage_document_v26
      SELECT *
      FROM jsonb_to_recordset($1::jsonb)
      AS x(
        id TEXT,
        "drugId" TEXT,
        "sourceLocator" TEXT,
        "rawData" JSONB
      )
      `
    );

    // Check identity and version before updating.

    const invalidStrength=await c.query(`
      SELECT count(*)::int AS total

      FROM stage_strength_v26 s

      LEFT JOIN public.drug_ingredients l
        ON l.id=s.id

      LEFT JOIN public.drugs d
        ON d.id=l."drugId"

      LEFT JOIN public.active_ingredients a
        ON a.id=l."ingredientId"

      WHERE l.id IS NULL
        OR l."drugId" IS DISTINCT FROM s."drugId"
        OR l."ingredientId" IS DISTINCT FROM s."ingredientId"
        OR d."dataVersionId" IS DISTINCT FROM $1
        OR a."dataVersionId" IS DISTINCT FROM $1
    `,[VERSION]);

    check(
      'DQ-004 | All strength identities match',
      invalidStrength.rows[0].total===0,
      invalidStrength.rows[0]
    );

    const invalidDocs=await c.query(`
      SELECT count(*)::int AS total

      FROM stage_document_v26 s

      LEFT JOIN public.drug_documents d
        ON d.id=s.id

      LEFT JOIN public.drugs p
        ON p.id=d."drugId"

      WHERE d.id IS NULL
        OR d."drugId" IS DISTINCT FROM s."drugId"
        OR d."sourceLocator"
           IS DISTINCT FROM s."sourceLocator"
        OR p."dataVersionId"
           IS DISTINCT FROM $1
    `,[VERSION]);

    check(
      'DQ-005 | All document identities match',
      invalidDocs.rows[0].total===0,
      invalidDocs.rows[0]
    );

    // Reject overwriting reviewed or conflicting data.

    const strengthConflicts=await c.query(`
      SELECT count(*)::int AS total

      FROM stage_strength_v26 s

      JOIN public.drug_ingredients l
        ON l.id=s.id

      WHERE l."mappingStatus"='VERIFIED'
         OR l."reviewedAt" IS NOT NULL
         OR l."reviewedById" IS NOT NULL

         OR (
           l."strengthValue" IS NOT NULL
           AND l."strengthValue"
             IS DISTINCT FROM s."strengthValue"
         )

         OR (
           l."strengthUnit" IS NOT NULL
           AND l."strengthUnit"
             IS DISTINCT FROM s."strengthUnit"
         )

         OR (
           l."denominatorValue" IS NOT NULL
           AND l."denominatorValue"
             IS DISTINCT FROM s."denominatorValue"
         )

         OR (
           l."denominatorUnit" IS NOT NULL
           AND l."denominatorUnit"
             IS DISTINCT FROM s."denominatorUnit"
         )
    `);

    check(
      'DQ-006 | No verified or conflicting strengths',
      strengthConflicts.rows[0].total===0,
      strengthConflicts.rows[0]
    );

    const docConflicts=await c.query(`
      SELECT count(*)::int AS total

      FROM stage_document_v26 s

      JOIN public.drug_documents d
        ON d.id=s.id

      WHERE d."rawData" IS NOT NULL
        AND d."rawData"
          IS DISTINCT FROM s."rawData"
    `);

    check(
      'DQ-007 | No conflicting document metadata',
      docConflicts.rows[0].total===0,
      docConflicts.rows[0]
    );

    // Update only candidate fields.
    // Never mark clinical data VERIFIED.

    const updatedStrength=await c.query(`
      UPDATE public.drug_ingredients l

      SET
        "strengthValue"=s."strengthValue",
        "strengthUnit"=s."strengthUnit",
        "denominatorValue"=s."denominatorValue",
        "denominatorUnit"=s."denominatorUnit",
        "mappingStatus"='NEEDS_REVIEW'

      FROM stage_strength_v26 s

      WHERE l.id=s.id
        AND l."drugId"=s."drugId"
        AND l."ingredientId"=s."ingredientId"
        AND l."mappingStatus"<>'VERIFIED'
        AND l."reviewedAt" IS NULL
        AND l."reviewedById" IS NULL
    `);

    check(
      'DQ-008 | Strength candidates updated',
      updatedStrength.rowCount===28416,
      updatedStrength.rowCount
    );

    const updatedDocs=await c.query(`
      UPDATE public.drug_documents d

      SET
        "rawData"=s."rawData",
        "updatedAt"=now()

      FROM stage_document_v26 s

      WHERE d.id=s.id
        AND d."drugId"=s."drugId"
        AND d."sourceLocator"=s."sourceLocator"
    `);

    check(
      'DQ-009 | Document metadata restored',
      updatedDocs.rowCount===16799,
      updatedDocs.rowCount
    );

    // Verify every written value.

    const strengthMismatch=await c.query(`
      SELECT count(*)::int AS total

      FROM stage_strength_v26 s

      JOIN public.drug_ingredients l
        ON l.id=s.id

      WHERE
        l."strengthValue"
          IS DISTINCT FROM s."strengthValue"

        OR l."strengthUnit"
          IS DISTINCT FROM s."strengthUnit"

        OR l."denominatorValue"
          IS DISTINCT FROM s."denominatorValue"

        OR l."denominatorUnit"
          IS DISTINCT FROM s."denominatorUnit"

        OR l."mappingStatus"<>'NEEDS_REVIEW'
    `);

    check(
      'DQ-010 | All written strengths match',
      strengthMismatch.rows[0].total===0
    );

    const docMismatch=await c.query(`
      SELECT count(*)::int AS total

      FROM stage_document_v26 s

      JOIN public.drug_documents d
        ON d.id=s.id

      WHERE d."rawData"
        IS DISTINCT FROM s."rawData"
    `);

    check(
      'DQ-011 | All metadata values match',
      docMismatch.rows[0].total===0
    );

    const verification=await c.query(`
      SELECT
        (
          SELECT count(*)::int
          FROM drug_ingredients
          WHERE "mappingStatus"='VERIFIED'
        ) AS verified_links,

        (
          SELECT count(*)::int
          FROM ingredient_mappings
          WHERE "reviewStatus"='VERIFIED'
        ) AS verified_mappings,

        (
          SELECT count(*)::int
          FROM drug_interactions
          WHERE "reviewStatus"='VERIFIED'
        ) AS verified_interactions,

        (
          SELECT count(*)::int
          FROM drug_interactions
          WHERE level='GREEN'
        ) AS green_interactions
    `);

    check(
      'DQ-012 | No automatic clinical verification',
      Object.values(
        verification.rows[0]
      ).every(value=>value===0),
      verification.rows[0]
    );

    const after=await catalogCounts();

    check(
      'DQ-013 | Catalog counts preserved',
      JSON.stringify(before)===
        JSON.stringify(after),
      after
    );

    const coverage=await c.query(`
      SELECT

        (
          SELECT count(*)::int
          FROM drug_ingredients
          WHERE "strengthValue" IS NOT NULL
            AND "strengthUnit" IS NOT NULL
        ) AS numeric_strengths,

        (
          SELECT count(*)::int
          FROM drug_ingredients
          WHERE "denominatorValue" IS NOT NULL
            AND "denominatorUnit" IS NOT NULL
        ) AS concentrations,

        (
          SELECT count(*)::int
          FROM drug_documents
          WHERE "rawData" IS NOT NULL
        ) AS document_metadata,

        (
          SELECT count(*)::int
          FROM drugs
          WHERE route IS NOT NULL
            AND btrim(route)<>''
        ) AS known_routes,

        (
          SELECT count(*)::int
          FROM dosage_rules
        ) AS dosage_rules
    `);

    check(
      'DQ-014 | Expected enrichment coverage',
      coverage.rows[0].numeric_strengths===28416 &&
      coverage.rows[0].document_metadata===16799,
      coverage.rows[0]
    );

    // Record provenance for the enrichment operation.

    const provenance={
      stage:'V2_6_DATA_ENRICHMENT',
      strengthSha256:strengths.sha256,
      documentSha256:documents.sha256,
      strengthRecords:28416,
      documentRecords:16799,
      clinicalVerified:false
    };

    await c.query(`
      INSERT INTO public.audit_logs (
        id,
        action,
        "entityType",
        "entityId",
        "changeData",
        "createdAt"
      )
      VALUES (
        $1,
        'ENRICH_DRAFT_CATALOG',
        'DataVersion',
        $2,
        $3::jsonb,
        now()
      )
    `,[
      'enrichment_'+crypto.randomUUID(),
      VERSION,
      JSON.stringify(provenance)
    ]);

    check(
      'DQ-015 | Enrichment provenance recorded',
      true
    );

    if(APPLY){

      await c.query('COMMIT');

      committed=true;

    }else{

      await c.query('ROLLBACK');
    }

    console.log('\n===== FINAL SUMMARY =====');

    console.log(JSON.stringify({
      stage:'DATABASE_V2_6_ENRICHMENT',
      mode:APPLY?'APPLY':'DRY_RUN',
      total:results.length,
      passed:results.filter(r=>r.passed).length,
      failed:0,
      committed,
      clinicalVerified:false,
      coverage:coverage.rows[0],
      provenance,
      results
    },null,2));

    console.log(
      APPLY
        ? 'V2.6 TEST DATABASE ENRICHMENT COMPLETED'
        : 'V2.6 DRY RUN PASSED - ALL CHANGES ROLLED BACK'
    );

  }catch(e){

    if(!committed){

      await c.query('ROLLBACK').catch(()=>{});

      console.error('TRANSACTION NOT COMMITTED');
    }

    throw e;

  }finally{

    await c.end();
  }
}

main().catch(e=>{

  console.error(
    'ENRICHMENT FAILED:',
    e.code||e.message
  );

  process.exitCode=1;
});
