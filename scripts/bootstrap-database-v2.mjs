import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

import {
  spawnSync
} from 'node:child_process';

import assert from 'node:assert/strict';
import pg from 'pg';

import {
  bootstrapUrl
} from './bootstrap-target.mjs';

import {
  verifyArtifacts
} from './bootstrap-artifacts.mjs';

const migrationNames=[

  '0001_initial',

  '0002_extend_drug_catalog',

  '0003_interaction_safety',

  '0004_ingredient_mapping_governance',

  '0005_guest_and_medication_context',

  '0006_catalog_governance'
];

const url=bootstrapUrl();

const root=process.cwd();

const cli=path.join(

  root,

  'node_modules',

  'prisma',

  'build',

  'index.js'
);

assert.ok(
  fs.existsSync(cli),
  'Prisma CLI missing'
);

const env={

  ...process.env,

  DATABASE_URL:url.toString(),

  BOOTSTRAP_DATABASE_URL:url.toString(),

  CATALOG_MAX_MIB:'300',

  CATALOG_BATCH_SIZE:'1000'
};

function run(args){

  const result=spawnSync(

    process.execPath,

    args,

    {

      cwd:root,

      env,

      stdio:'inherit',

      windowsHide:true
    }
  );

  if(result.error){

    throw result.error;
  }

  assert.equal(

    result.status,

    0,

    'Process failed: '+args.join(' ')
  );
}

async function main(){

  await verifyArtifacts();

  const client=new pg.Client({

    connectionString:url.toString(),

    connectionTimeoutMillis:30000
  });

  let work=null;
  let config=null;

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

    const lock=await client.query(`

      SELECT pg_try_advisory_lock(

        721762,

        20261130

      ) AS acquired
    `);

    assert.equal(
      lock.rows[0].acquired,
      true,
      'Another bootstrap is running'
    );

    const existing=await client.query(`

      SELECT count(*)::int AS n

      FROM information_schema.tables

      WHERE table_schema='public'

      AND table_type='BASE TABLE'
    `);

    assert.equal(

      existing.rows[0].n,

      0,

      'Fresh empty database required'
    );

    console.log(
      'PASS: Empty isolated database'
    );

    work=fs.mkdtempSync(

      path.join(
        os.tmpdir(),
        'sp-bootstrap-'
      )
    );

    const migrationDir=
      path.join(work,'migrations');

    fs.mkdirSync(migrationDir);

    fs.copyFileSync(

      'prisma/migrations/migration_lock.toml',

      path.join(
        migrationDir,
        'migration_lock.toml'
      )
    );

    // Temporary config stays in project root
    // to resolve installed Prisma packages.

    config=path.join(

      root,

      '.bootstrap-prisma-'+

      process.pid+'.config.ts'
    );

    fs.writeFileSync(

      config,

      [

        "import {defineConfig} from 'prisma/config';",

        "export default defineConfig({",

        "schema:"+JSON.stringify(

          path.join(
            root,
            'prisma',
            'schema.prisma'
          )

        )+",",

        "migrations:{path:"+

          JSON.stringify(
            migrationDir
          )+"},",

        "datasource:{url:process.env.DATABASE_URL}",

        "});"

      ].join('\n'),

      {

        encoding:'utf8',

        flag:'wx'
      }
    );

    function addMigration(name){

      fs.cpSync(

        path.join(
          root,
          'prisma',
          'migrations',
          name
        ),

        path.join(
          migrationDir,
          name
        ),

        {recursive:true}
      );

      console.log(
        'Prepared migration:',
        name
      );
    }

    function deploy(){

      run([

        cli,

        'migrate',

        'deploy',

        '--config',

        config
      ]);
    }

    console.log(
      '\n===== STAGE 1: DATABASE V1 ====='
    );

    addMigration(migrationNames[0]);

    addMigration(migrationNames[1]);

    deploy();

    console.log(
      '\n===== STAGE 2: CATALOG IMPORT ====='
    );

    run([

      'scripts/import-bootstrap-v1.mjs',

      '--apply'
    ]);

    console.log(
      '\n===== STAGE 3: DATABASE V2 ====='
    );

    for(const name of
      migrationNames.slice(2,5)){

      addMigration(name);
    }

    deploy();

    console.log(
      '\n===== STAGE 4: ENRICHMENT ====='
    );

    run([

      'scripts/enrich-bootstrap-v26.mjs',

      '--apply'
    ]);

    console.log(
      '\n===== STAGE 5: GOVERNANCE ====='
    );

    addMigration(migrationNames[5]);

    deploy();

    console.log(
      '\n===== STAGE 6: MIGRATION STATUS ====='
    );

    run([

      cli,

      'migrate',

      'status',

      '--config',

      'prisma7.config.ts'
    ]);

    console.log(
      '\n===== STAGE 7: FINAL AUDIT ====='
    );

    run([
      'scripts/bootstrap-audit.mjs'
    ]);

    console.log(
      '\n===== STAGE 8: ARTIFACT RECHECK ====='
    );

    await verifyArtifacts();

    console.log(
      'BE-05A BOOTSTRAP DATABASE COMPLETED'
    );

  }finally{

    await client.end().catch(()=>{});

    if(config){

      fs.rmSync(
        config,
        {force:true}
      );
    }

    if(work){

      fs.rmSync(

        work,

        {
          recursive:true,
          force:true
        }
      );
    }
  }
}

main().catch(error=>{

  const message=String(
    error.message||error
  ).replace(

    /postgres(?:ql)?:\/\/[^\s]+/gi,

    '[REDACTED_DATABASE_URL]'
  );

  console.error(
    'BOOTSTRAP FAILED:',
    message
  );

  console.error(
    'Do not reset any database. Inspect completed stages.'
  );

  process.exitCode=1;
});
