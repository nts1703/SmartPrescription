import assert from 'node:assert/strict';
import pg from 'pg';

import {bootstrapUrl} from './bootstrap-target.mjs';

const expectedTables={

  users:0,
  profiles:0,
  password_reset_tokens:0,
  consents:0,
  prescriptions:0,
  prescription_items:0,
  ocr_results:0,
  guest_sessions:0,
  prescription_contexts:0,
  prescription_context_items:0,

  drugs:55030,
  active_ingredients:7619,
  drug_ingredients:59816,
  drug_aliases:0,
  active_ingredient_aliases:16755,
  ingredient_mappings:706,
  drug_documents:16799,
  drug_clinical_information:0,

  drug_interactions:160235,
  dosage_rules:0,
  analysis_results:0,
  analysis_alerts:0,

  data_sources:2,
  data_versions:1,
  data_import_batches:7,

  audit_logs:1,
  feedbacks:0
};

const client=new pg.Client({

  connectionString:bootstrapUrl().toString(),

  connectionTimeoutMillis:30000
});

try{

  await client.connect();

  const identity=await client.query(`
    SELECT
      current_database() AS name,
      current_schema() AS schema
  `);

  assert.equal(
    identity.rows[0].name,
    'bootstrap_v2'
  );

  assert.equal(
    identity.rows[0].schema,
    'public'
  );

  const tables=await client.query(`

    SELECT table_name

    FROM information_schema.tables

    WHERE table_schema='public'

    AND table_type='BASE TABLE'

    AND table_name<>'_prisma_migrations'

    ORDER BY table_name
  `);

  assert.deepEqual(

    tables.rows.map(
      r=>r.table_name
    ).sort(),

    Object.keys(expectedTables).sort()
  );

  console.log(
    'PASS: All 27 business tables'
  );

  for(const [table,expected] of
    Object.entries(expectedTables)){

    const result=await client.query(

      'SELECT count(*)::int AS n FROM public."'+
      table+'"'
    );

    assert.equal(

      result.rows[0].n,

      expected,

      'Unexpected count: '+table
    );

    console.log(
      'PASS: Table count',
      table,
      expected
    );
  }

  const migrations=await client.query(`

    SELECT migration_name

    FROM public._prisma_migrations

    WHERE finished_at IS NOT NULL

    AND rolled_back_at IS NULL

    ORDER BY migration_name
  `);

  assert.deepEqual(

    migrations.rows.map(
      r=>r.migration_name
    ),

    [

      '0001_initial',

      '0002_extend_drug_catalog',

      '0003_interaction_safety',

      '0004_ingredient_mapping_governance',

      '0005_guest_and_medication_context',

      '0006_catalog_governance'
    ]
  );

  console.log('PASS: All 6 migrations');

  const unfinished=await client.query(`

    SELECT count(*)::int AS n

    FROM public._prisma_migrations

    WHERE finished_at IS NULL

    AND rolled_back_at IS NULL
  `);

  assert.equal(
    unfinished.rows[0].n,
    0
  );

  const checks=[

    [
      'Completed import batches',
      `SELECT count(*)::int AS n
       FROM data_import_batches
       WHERE status='COMPLETED'`,
      7
    ],

    [
      'Numeric strengths',
      `SELECT count(*)::int AS n
       FROM drug_ingredients
       WHERE "strengthValue" IS NOT NULL
       AND "strengthUnit" IS NOT NULL`,
      28416
    ],

    [
      'Concentrations',
      `SELECT count(*)::int AS n
       FROM drug_ingredients
       WHERE "denominatorValue" IS NOT NULL
       AND "denominatorUnit" IS NOT NULL`,
      2738
    ],

    [
      'Document metadata',
      `SELECT count(*)::int AS n
       FROM drug_documents
       WHERE "rawData" IS NOT NULL`,
      16799
    ],

    [
      'RED candidates',
      `SELECT count(*)::int AS n
       FROM drug_interactions
       WHERE level='RED'`,
      26914
    ],

    [
      'YELLOW candidates',
      `SELECT count(*)::int AS n
       FROM drug_interactions
       WHERE level='YELLOW'`,
      103508
    ],

    [
      'UNKNOWN interactions',
      `SELECT count(*)::int AS n
       FROM drug_interactions
       WHERE level='UNKNOWN'`,
      29813
    ],

    [
      'GREEN interactions',
      `SELECT count(*)::int AS n
       FROM drug_interactions
       WHERE level='GREEN'`,
      0
    ],

    [
      'Verified interactions',
      `SELECT count(*)::int AS n
       FROM drug_interactions
       WHERE "reviewStatus"='VERIFIED'`,
      0
    ],

    [
      'Verified mappings',
      `SELECT count(*)::int AS n
       FROM ingredient_mappings
       WHERE "reviewStatus"='VERIFIED'`,
      0
    ],

    [
      'Verified drug ingredients',
      `SELECT count(*)::int AS n
       FROM drug_ingredients
       WHERE "mappingStatus"='VERIFIED'`,
      0
    ],

    [
      'Verified ingredient aliases',
      `SELECT count(*)::int AS n
       FROM active_ingredient_aliases
       WHERE "isVerified"=true`,
      0
    ],

    [
      'Invalid interaction pairs',
      `SELECT count(*)::int AS n
       FROM drug_interactions
       WHERE "ingredientAId">="ingredientBId"`,
      0
    ],

    [
      'Catalog remains draft',
      `SELECT count(*)::int AS n
       FROM data_versions
       WHERE id='sp26v1_version'
       AND status='DRAFT'
       AND "isCurrent"=false`,
      1
    ],

    [
      'Published versions',
      `SELECT count(*)::int AS n
       FROM data_versions
       WHERE status='PUBLISHED'`,
      0
    ],

    [
      'Active drugs missing ingredients',
      `SELECT count(*)::int AS n
       FROM drugs d
       WHERE d."isActive"=true
       AND NOT EXISTS(
         SELECT 1
         FROM drug_ingredients l
         WHERE l."drugId"=d.id
       )`,
      9158
    ]
  ];

  for(const [name,sql,expected] of checks){

    const result=await client.query(sql);

    assert.equal(
      result.rows[0].n,
      expected,
      name
    );

    console.log(
      'PASS:',
      name,
      expected
    );
  }

  const size=await client.query(`

    SELECT pg_database_size(
      current_database()
    ) AS bytes
  `);

  console.log(

    'DATABASE SIZE MiB:',

    (
      Number(size.rows[0].bytes)/1048576
    ).toFixed(2)
  );

  console.log(
    'BE-05A BOOTSTRAP DATABASE AUDIT PASSED'
  );

}finally{

  await client.end();
}
