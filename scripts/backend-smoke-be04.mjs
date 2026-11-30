import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {unlink,writeFile} from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import sharp from 'sharp';
const base=process.argv[2]||'http://127.0.0.1:3109';
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
const withOcr=process.argv.includes('--ocr');
const identities=[];
const reportPath=path.join('data','reports',`backend_v3_smoke_accounts_${randomUUID()}.json`);
const saveReport=()=>writeFile(reportPath,JSON.stringify({syntheticOnly:true,identities},null,2));
const url=new URL(process.env.DATABASE_URL||'');if(url.hostname.endsWith('.neon.tech'))url.searchParams.set('sslmode','verify-full');
const client=new pg.Client({connectionString:url.toString()});
function jar(){return new Map();}
async function request(p,status,{method='GET',json,body,headers={},cookies,timeout=30000,raw=false}={}){
  const h={...headers}; if(cookies?.size)h.Cookie=[...cookies].map(([k,v])=>`${k}=${v}`).join('; ');
  if(json!==undefined){h['Content-Type']='application/json';body=JSON.stringify(json);}
  if(method!=='GET'&&!h.Origin)h.Origin=base;
  const res=await fetch(base+p,{method,body,headers:h,redirect:'manual',signal:AbortSignal.timeout(timeout)});
  if(cookies)for(const c of res.headers.getSetCookie()){const first=c.split(';',1)[0];const i=first.indexOf('=');if(i>0){const key=first.slice(0,i),value=first.slice(i+1);if(value)cookies.set(key,value);else cookies.delete(key);}}
  if(raw){assert.equal(res.status,status,`${method} ${p}: HTTP ${res.status}`);console.log(`PASS ${method} ${p}: ${status}`);return res;}
  const result=await res.json().catch(()=>null);assert.equal(res.status,status,`${method} ${p}: HTTP ${res.status} ${result?.error?.code??''}`);console.log(`PASS ${method} ${p}: ${status}`);return result;
}
async function account(){
  const email=`sp-smoke-${randomUUID()}@example.invalid`,password=randomBytes(24).toString('base64url');const cookies=jar();
  const record={email,id:null};identities.push(record);await saveReport();
  const registered=await request('/api/auth/register',201,{method:'POST',json:{email,name:'Synthetic smoke test',password}});record.id=registered.data.id;await saveReport();
  const csrf=await request('/api/auth/csrf',200,{cookies});assert.ok(csrf.csrfToken);
  const res=await fetch(base+'/api/auth/callback/credentials',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','Origin':base,'Cookie':[...cookies].map(([k,v])=>`${k}=${v}`).join('; ')},body:new URLSearchParams({email,password,csrfToken:csrf.csrfToken,callbackUrl:base+'/'}),redirect:'manual',signal:AbortSignal.timeout(30000)});
  for(const c of res.headers.getSetCookie()){const first=c.split(';',1)[0];const i=first.indexOf('=');if(i>0)cookies.set(first.slice(0,i),first.slice(i+1));}
  assert.ok([200,302,303].includes(res.status),'Credentials callback failed');
  const me=await request('/api/me',200,{cookies});assert.equal(me.data.id,record.id);return {cookies,id:record.id,email,password};
}

import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

assert.equal(
  new URL(process.env.DATABASE_URL).hostname,
  'ep-calm-fog-biuo53dx.c-5.ap-southeast-1.aws.neon.tech'
);

const terms={
  consentType:'TERMS',
  version:'sp-demo-v1',
  accepted:true
};

const guestCookies=[];

async function startGuest(){

  const cookies=jar();

  guestCookies.push(cookies);

  const session=await request(
    '/api/guest/session',
    201,
    {
      method:'POST',
      cookies
    }
  );

  assert.equal(
    session.data.status,
    'ACTIVE'
  );

  assert.equal(
    session.data.consentAccepted,
    false
  );

  return cookies;
}

async function acceptGuest(cookies){

  return request(
    '/api/guest/consent',
    200,
    {
      method:'POST',
      cookies,
      json:{
        version:'sp-demo-v1',
        accepted:true
      }
    }
  );
}

async function login(email,password){

  const cookies=jar();

  const csrf=await request(
    '/api/auth/csrf',
    200,
    {cookies}
  );

  const response=await fetch(
    base+'/api/auth/callback/credentials',
    {
      method:'POST',
      headers:{
        'Content-Type':
          'application/x-www-form-urlencoded',

        Origin:base,

        Cookie:[...cookies]
          .map(([k,v])=>`${k}=${v}`)
          .join('; ')
      },

      body:new URLSearchParams({
        email,
        password,
        csrfToken:csrf.csrfToken,
        callbackUrl:base+'/'
      }),

      redirect:'manual',

      signal:AbortSignal.timeout(30000)
    }
  );

  for(const cookie of response.headers.getSetCookie()){

    const first=cookie.split(';',1)[0];

    const index=first.indexOf('=');

    if(index>0){

      cookies.set(
        first.slice(0,index),
        first.slice(index+1)
      );
    }
  }

  return cookies;
}



// ========================================
// BE-04 Administration and Drug Lookup
// ========================================

let failure=false;

const testHost=
  'ep-calm-fog-biuo53dx.c-5.ap-southeast-1.aws.neon.tech';

assert.equal(
  new URL(process.env.DATABASE_URL||'').hostname,
  testHost,
  'Refusing non-test database'
);

const fixture='sp-be04-'+randomUUID();

const ids={

  source:fixture+'-source',

  drug:fixture+'-drug',

  ingredientA:fixture+'-a',

  ingredientB:fixture+'-b',

  mapping:fixture+'-mapping',

  interaction:fixture+'-interaction',

  link:fixture+'-link',

  batch:fixture+'-batch'
};

const governance=
  '/api/admin/catalog-governance';

let versionId=null;

let adminId=null;

let connected=false;

function check(name,fn){

  fn();

  console.log('PASS: '+name);
}

async function mutate(
  cookies,
  json,
  status=200
){

  return request(

    governance,

    status,

    {
      method:'POST',
      cookies,
      json
    }
  );
}

async function seedFixture(){

  await client.query('BEGIN');

  try{

    await client.query(`
      INSERT INTO data_sources
      (
        id,name,"sourceType",citation
      )
      VALUES ($1,$2,$3,$4)
    `,[
      ids.source,
      fixture,
      'SYNTHETIC_TEST',
      'Synthetic fixture - not clinical evidence'
    ]);

    for(const [id,suffix] of [

      [ids.ingredientA,'a'],

      [ids.ingredientB,'b']

    ]){

      await client.query(`
        INSERT INTO active_ingredients
        (
          id,
          code,
          "dataVersionId",
          "sourceId",
          name,
          "nameNormalized",
          "sourceLocator",
          "updatedAt"
        )
        VALUES (
          $1,$2,$3,$4,$5,$6,$7,now()
        )
      `,[
        id,
        id,
        versionId,
        ids.source,
        fixture+' '+suffix,
        fixture+' '+suffix,
        'synthetic-test'
      ]);
    }

    await client.query(`
      INSERT INTO drugs
      (
        id,
        code,
        "dataVersionId",
        "sourceId",
        name,
        "nameNormalized",
        "sourceLocator",
        "updatedAt"
      )
      VALUES (
        $1,$2,$3,$4,$5,$6,$7,now()
      )
    `,[
      ids.drug,
      ids.drug,
      versionId,
      ids.source,
      fixture+' drug',
      fixture+' drug',
      'synthetic-test'
    ]);

    await client.query(`
      INSERT INTO drug_ingredients
      (
        id,
        "drugId",
        "ingredientId",
        "mappingStatus"
      )
      VALUES ($1,$2,$3,'NEEDS_REVIEW')
    `,[
      ids.link,
      ids.drug,
      ids.ingredientA
    ]);

    await client.query(`
      INSERT INTO ingredient_mappings
      (
        id,
        "sourceIngredientId",
        "targetIngredientId",
        "dataVersionId",
        "matchMethod",
        "sourceLocator",
        "reviewStatus",
        "updatedAt"
      )
      VALUES (
        $1,$2,$3,$4,$5,$6,
        'NEEDS_REVIEW',now()
      )
    `,[
      ids.mapping,
      ids.ingredientA,
      ids.ingredientB,
      versionId,
      'SYNTHETIC_TEST',
      'synthetic-test'
    ]);

    const pair=[
      ids.ingredientA,
      ids.ingredientB
    ].sort();

    await client.query(`
      INSERT INTO drug_interactions
      (
        id,
        "ingredientAId",
        "ingredientBId",
        "dataVersionId",
        "sourceId",
        level,
        evidence,
        "sourceSeverity",
        "sourceLocator",
        "reviewStatus",
        "updatedAt"
      )
      VALUES (
        $1,$2,$3,$4,$5,
        'RED',
        'INTERACTION_FOUND',
        'Major',
        'synthetic-test',
        'NEEDS_REVIEW',
        now()
      )
    `,[
      ids.interaction,
      pair[0],
      pair[1],
      versionId,
      ids.source
    ]);

    await client.query(`
      INSERT INTO data_import_batches
      (
        id,
        "sourceId",
        "dataVersionId",
        name,
        status,
        "totalRecords",
        "processedRecords",
        "insertedRecords",
        "completedAt",
        "updatedAt"
      )
      VALUES (
        $1,$2,$3,$4,
        'COMPLETED',
        1,1,1,now(),now()
      )
    `,[
      ids.batch,
      ids.source,
      versionId,
      fixture
    ]);

    await client.query('COMMIT');

    console.log(
      'PASS: Synthetic catalog fixture created'
    );

  }catch(error){

    await client.query('ROLLBACK');

    throw error;
  }
}

async function cleanupFixture(){

  if(!versionId){

    const found=await client.query(
      'SELECT id FROM data_versions WHERE version=$1',
      [fixture]
    );

    versionId=found.rows[0]?.id??null;
  }

  if(!versionId)return;

  await client.query('BEGIN');

  try{

    const version=await client.query(`
      SELECT version,status,"isCurrent"
      FROM data_versions
      WHERE id=$1
      FOR UPDATE
    `,[versionId]);

    if(version.rowCount){

      assert.equal(
        version.rows[0].version,
        fixture
      );

      assert.ok([
        'DRAFT','IN_REVIEW'
      ].includes(
        version.rows[0].status
      ));

      assert.equal(
        version.rows[0].isCurrent,
        false
      );
    }

    await client.query(`
      DELETE FROM ingredient_mappings
      WHERE id=$1 AND "dataVersionId"=$2
    `,[ids.mapping,versionId]);

    await client.query(`
      DELETE FROM drug_interactions
      WHERE id=$1 AND "dataVersionId"=$2
    `,[ids.interaction,versionId]);

    await client.query(`
      DELETE FROM drug_ingredients
      WHERE id=$1 AND "drugId"=$2
    `,[ids.link,ids.drug]);

    await client.query(`
      DELETE FROM data_import_batches
      WHERE id=$1 AND "dataVersionId"=$2
    `,[ids.batch,versionId]);

    await client.query(`
      DELETE FROM drugs
      WHERE id=$1 AND "dataVersionId"=$2
    `,[ids.drug,versionId]);

    await client.query(`
      DELETE FROM active_ingredients
      WHERE id=ANY($1::text[])
      AND "dataVersionId"=$2
    `,[
      [ids.ingredientA,ids.ingredientB],
      versionId
    ]);

    if(adminId){

      await client.query(`
        DELETE FROM audit_logs
        WHERE "actorId"=$1
        AND "entityId"=ANY($2::text[])
      `,[
        adminId,
        [
          versionId,
          ids.mapping,
          ids.interaction
        ]
      ]);
    }

    await client.query(`
      DELETE FROM data_versions
      WHERE id=$1 AND version=$2
      AND status IN ('DRAFT','IN_REVIEW')
      AND "isCurrent"=false
    `,[versionId,fixture]);

    await client.query(`
      DELETE FROM data_sources
      WHERE id=$1
      AND "sourceType"='SYNTHETIC_TEST'
      AND name=$2
    `,[ids.source,fixture]);

    await client.query('COMMIT');

    console.log(
      'PASS: Synthetic catalog fixture removed'
    );

  }catch(error){

    await client.query('ROLLBACK');

    throw error;
  }
}

try{

  await client.connect();

  connected=true;

  const realVersion=(
    await client.query(`
      SELECT id,version,status,"isCurrent"
      FROM data_versions
      WHERE version=$1
    `,[
      'smartprescription-catalog-20261129-draft-v1'
    ])
  ).rows[0];

  assert.ok(realVersion);

  assert.equal(
    realVersion.status,
    'DRAFT'
  );

  const beforeCatalog=(
    await client.query(`
      SELECT

        (SELECT count(*)::int
         FROM drugs
         WHERE "dataVersionId"=$1) AS drugs,

        (SELECT count(*)::int
         FROM active_ingredients
         WHERE "dataVersionId"=$1) AS ingredients,

        (SELECT count(*)::int
         FROM drug_interactions
         WHERE "dataVersionId"=$1) AS interactions,

        (SELECT count(*)::int
         FROM drug_interactions
         WHERE "dataVersionId"=$1
         AND "reviewStatus"='VERIFIED') AS verified

    `,[realVersion.id])
  ).rows[0];

  const user=await account();

  const admin=await account();

  adminId=admin.id;

  const promoted=await client.query(`
    UPDATE users
    SET role='ADMIN',"updatedAt"=now()
    WHERE id=$1
    AND email LIKE 'sp-smoke-%@example.invalid'
    AND role='USER'
  `,[admin.id]);

  assert.equal(promoted.rowCount,1);

  // ========================================
  // A. AUTHORIZATION
  // ========================================

  const resources=[

    'statistics',

    'drugs',

    'ingredients',

    'interactions',

    'ingredient-mappings',

    'drug-ingredients',

    'dosage-rules',

    'drug-documents',

    'clinical-information',

    'drug-aliases',

    'data-sources',

    'data-versions',

    'imports',

    'reviews',

    'feedback',

    'audit-logs'
  ];

  for(const resource of resources){

    const endpoint='/api/admin/'+resource;

    await request(endpoint,401);

    await request(
      endpoint,
      403,
      {cookies:user.cookies}
    );

    const result=await request(
      endpoint,
      200,
      {cookies:admin.cookies}
    );

    assert.ok(result.data);

    if(resource!=='statistics'){

      assert.ok(
        Array.isArray(result.data.items)
      );
    }
  }

  await request(

    governance+
      '?versionId='+realVersion.id,

    403,

    {cookies:user.cookies}
  );

  const createInput={

    action:'CREATE_VERSION',

    version:fixture,

    description:
      'Synthetic administration HTTP test only'
  };

  await mutate(
    user.cookies,
    createInput,
    403
  );

  await request(
    governance,
    403,
    {
      method:'POST',

      cookies:admin.cookies,

      headers:{
        Origin:'https://example.invalid'
      },

      json:createInput
    }
  );

  // ========================================
  // B. CATALOG QUALITY DIAGNOSTICS
  // ========================================

  const readiness=(
    await request(

      governance+
        '?versionId='+realVersion.id,

      200,

      {cookies:admin.cookies}
    )
  ).data;

  check('Production publication disabled',()=>{

    assert.equal(
      readiness.publicationEnabled,
      false
    );

    assert.equal(
      readiness.readyForPublication,
      false
    );
  });

  check('Catalog counts match database',()=>{

    assert.equal(
      readiness.counts.drugs,
      beforeCatalog.drugs
    );

    assert.equal(
      readiness.counts.ingredients,
      beforeCatalog.ingredients
    );

    assert.equal(
      readiness.counts.interactions,
      beforeCatalog.interactions
    );
  });

  console.log(
    'CATALOG READINESS:',
    JSON.stringify(readiness,null,2)
  );

  // ========================================
  // C. CREATE VERSION
  // ========================================

  const created=(
    await mutate(
      admin.cookies,
      createInput
    )
  ).data;

  versionId=created.id;

  check('New version is isolated draft',()=>{

    assert.equal(created.version,fixture);

    assert.equal(created.status,'DRAFT');

    assert.equal(created.isCurrent,false);
  });

  await mutate(
    admin.cookies,
    createInput,
    409
  );

  await mutate(
    admin.cookies,
    {
      action:'CHANGE_VERSION_STATUS',

      versionId,

      status:'IN_REVIEW',

      expectedUpdatedAt:
        created.updatedAt
    },
    409
  );

  await mutate(
    admin.cookies,
    {
      action:'PUBLISH_VERSION',

      versionId
    },
    400
  );

  await seedFixture();

  // ========================================
  // D. VERSION TRANSITION
  // ========================================


  const mappingList=(
    await request(

      '/api/admin/ingredient-mappings'+
      '?versionId='+versionId+
      '&limit=50',

      200,

      {cookies:admin.cookies}
    )
  ).data;

  const mappingBefore=
    mappingList.items.find(
      row=>row.id===ids.mapping
    );

  assert.ok(
    mappingBefore,
    'Synthetic mapping missing from API'
  );

  assert.ok(
    mappingBefore.updatedAt
  );

  console.log(
    'MAPPING API TIMESTAMP:',
    mappingBefore.updatedAt
  );

  const mappingReview={

    action:'REVIEW_MAPPING',

    id:ids.mapping,

    reviewStatus:'VERIFIED',

    expectedUpdatedAt:
      mappingBefore.updatedAt,

    sourceLocator:'synthetic-test',

    note:
      'Synthetic test fixture review only'
  };

  await mutate(
    admin.cookies,
    mappingReview,
    409
  );

  const reviewVersion=(
    await mutate(
      admin.cookies,
      {
        action:'CHANGE_VERSION_STATUS',

        versionId,

        status:'IN_REVIEW',

        expectedUpdatedAt:
          created.updatedAt
      }
    )
  ).data;

  check('Version enters review',()=>{

    assert.equal(
      reviewVersion.status,
      'IN_REVIEW'
    );
  });

  await mutate(
    admin.cookies,
    {
      action:'CHANGE_VERSION_STATUS',

      versionId,

      status:'DRAFT',

      expectedUpdatedAt:
        created.updatedAt
    },
    409
  );

  // ========================================
  // E. REVIEW MAPPING
  // ========================================

  await mutate(
    user.cookies,
    mappingReview,
    403
  );


  const currentMappings=(
    await request(

      '/api/admin/ingredient-mappings'+
      '?versionId='+versionId+
      '&limit=50',

      200,

      {cookies:admin.cookies}
    )
  ).data;

  const currentMapping=
    currentMappings.items.find(
      row=>row.id===ids.mapping
    );

  assert.ok(currentMapping);

  assert.ok(currentMapping.updatedAt);

  mappingReview.expectedUpdatedAt=
    currentMapping.updatedAt;

  console.log(
    'MAPPING REVIEW TIMESTAMP:',
    currentMapping.updatedAt
  );

  const reviewedMapping=(
    await mutate(
      admin.cookies,
      mappingReview
    )
  ).data;

  check('Mapping reviewer assigned by server',()=>{

    assert.equal(
      reviewedMapping.reviewStatus,
      'VERIFIED'
    );

    assert.equal(
      reviewedMapping.reviewedById,
      admin.id
    );

    assert.ok(
      reviewedMapping.reviewedAt
    );
  });

  await mutate(
    admin.cookies,
    mappingReview,
    409
  );

  // ========================================
  // F. REVIEW INTERACTION
  // ========================================


  const interactionList=(
    await request(

      '/api/admin/interactions'+
      '?versionId='+versionId+
      '&limit=50',

      200,

      {cookies:admin.cookies}
    )
  ).data;

  const interactionBefore=
    interactionList.items.find(
      row=>row.id===ids.interaction
    );

  assert.ok(
    interactionBefore,
    'Synthetic interaction missing from API'
  );

  assert.ok(
    interactionBefore.updatedAt
  );

  console.log(
    'INTERACTION API TIMESTAMP:',
    interactionBefore.updatedAt
  );

  const interactionReview={

    action:'REVIEW_INTERACTION',

    id:ids.interaction,

    reviewStatus:'VERIFIED',

    expectedUpdatedAt:
      interactionBefore.updatedAt,

    sourceLocator:'synthetic-test',

    note:
      'Synthetic interaction review only'
  };

  await mutate(
    admin.cookies,
    interactionReview,
    422
  );

  const reviewedInteraction=(
    await mutate(
      admin.cookies,
      {
        ...interactionReview,

        mechanism:
          'Synthetic mechanism placeholder',

        clinicalEffect:
          'Synthetic effect placeholder',

        recommendation:
          'Synthetic recommendation placeholder'
      }
    )
  ).data;

  check('Synthetic interaction reviewed',()=>{

    assert.equal(
      reviewedInteraction.reviewStatus,
      'VERIFIED'
    );

    assert.equal(
      reviewedInteraction.reviewedById,
      admin.id
    );

    assert.equal(
      reviewedInteraction.level,
      'RED'
    );
  });

  await mutate(
    admin.cookies,
    interactionReview,
    409
  );

  const mappings=(
    await request(

      '/api/admin/ingredient-mappings'+
      '?versionId='+versionId+
      '&reviewStatus=VERIFIED',

      200,

      {cookies:admin.cookies}
    )
  ).data;

  check('Mapping filter returns fixture',()=>{

    assert.equal(mappings.total,1);

    assert.equal(
      mappings.items[0].id,
      ids.mapping
    );
  });

  const interactions=(
    await request(

      '/api/admin/interactions'+
      '?versionId='+versionId+
      '&reviewStatus=VERIFIED',

      200,

      {cookies:admin.cookies}
    )
  ).data;

  check('Interaction filter returns fixture',()=>{

    assert.equal(interactions.total,1);

    assert.equal(
      interactions.items[0].id,
      ids.interaction
    );
  });

  const audit=(
    await client.query(`
      SELECT action,"actorId","entityId"
      FROM audit_logs
      WHERE "actorId"=$1
      AND "entityId"=ANY($2::text[])
    `,[
      admin.id,
      [
        versionId,
        ids.mapping,
        ids.interaction
      ]
    ])
  ).rows;

  check('Audit records stored',()=>{

    for(const action of [

      'CREATE_CATALOG_VERSION',

      'CHANGE_CATALOG_STATUS',

      'REVIEW_INGREDIENT_MAPPING',

      'REVIEW_DRUG_INTERACTION'

    ]){

      assert.ok(
        audit.some(row=>row.action===action)
      );
    }
  });

  const returnedDraft=(
    await mutate(
      admin.cookies,
      {
        action:'CHANGE_VERSION_STATUS',

        versionId,

        status:'DRAFT',

        expectedUpdatedAt:
          reviewVersion.updatedAt
      }
    )
  ).data;

  check('Reviewed version can return to draft',()=>{

    assert.equal(
      returnedDraft.status,
      'DRAFT'
    );

    assert.equal(
      returnedDraft.isCurrent,
      false
    );
  });

  // ========================================
  // G. PUBLIC DRUG LOOKUP
  // ========================================

  const sample=(
    await client.query(`
      SELECT
        d.id,
        d.name,
        d."registrationNumber",
        ai.name AS ingredient

      FROM drugs d

      JOIN drug_ingredients di
        ON di."drugId"=d.id

      JOIN active_ingredients ai
        ON ai.id=di."ingredientId"

      WHERE d."dataVersionId"=$1

      AND d."isActive"=true

      AND length(d.name)
        BETWEEN 3 AND 100

      AND length(d."registrationNumber")
        BETWEEN 3 AND 100

      AND length(ai.name)
        BETWEEN 3 AND 100

      ORDER BY d.id

      LIMIT 1
    `,[realVersion.id])
  ).rows[0];

  assert.ok(sample);

  for(const [field,value] of [

    ['name',sample.name],

    ['registration',sample.registrationNumber],

    ['ingredient',sample.ingredient]

  ]){

    const found=(
      await request(
        '/api/drugs?limit=50&q='+
          encodeURIComponent(value),

        200
      )
    ).data;

    check('Lookup by '+field,()=>{

      assert.ok(
        found.pagination.total>0
      );

      assert.ok(
        found.items.length>0
      );

      assert.equal(
        found.catalog.version,
        realVersion.version
      );
    });
  }

  const detail=(
    await request(
      '/api/drugs/'+sample.id,
      200
    )
  ).data;

  check('Drug identity and source preserved',()=>{

    assert.equal(detail.id,sample.id);

    assert.equal(
      detail.registrationNumber,
      sample.registrationNumber
    );

    assert.ok(detail.source);

    assert.ok(detail.source.citation);

    assert.ok(
      Array.isArray(detail.ingredients)
    );

    assert.ok(
      Array.isArray(detail.missingFields)
    );
  });

  check('Draft clinical information withheld',()=>{

    assert.equal(
      detail.clinicalInformation.length,
      0
    );

    assert.equal(
      detail.clinicalInformationStatus,
      'INSUFFICIENT_VERIFIED_DATA'
    );
  });

  await request(
    '/api/drugs/'+sample.id+'/related',
    410
  );

  await request(
    '/api/drugs/'+ids.drug,
    404
  );

  const syntheticLookup=(
    await request(
      '/api/drugs?q='+
        encodeURIComponent(fixture),
      200
    )
  ).data;

  check('Synthetic catalog is not publicly visible',()=>{

    assert.equal(
      syntheticLookup.pagination.total,
      0
    );
  });

  // ========================================
  // H. PRESERVE REAL CATALOG
  // ========================================

  const afterCatalog=(
    await client.query(`
      SELECT

        (SELECT count(*)::int
         FROM drugs
         WHERE "dataVersionId"=$1) AS drugs,

        (SELECT count(*)::int
         FROM active_ingredients
         WHERE "dataVersionId"=$1) AS ingredients,

        (SELECT count(*)::int
         FROM drug_interactions
         WHERE "dataVersionId"=$1) AS interactions,

        (SELECT count(*)::int
         FROM drug_interactions
         WHERE "dataVersionId"=$1
         AND "reviewStatus"='VERIFIED') AS verified

    `,[realVersion.id])
  ).rows[0];

  const afterVersion=(
    await client.query(`
      SELECT status,"isCurrent"
      FROM data_versions
      WHERE id=$1
    `,[realVersion.id])
  ).rows[0];

  check('Real catalog counts unchanged',()=>{

    assert.deepEqual(
      afterCatalog,
      beforeCatalog
    );
  });

  check('Real catalog state unchanged',()=>{

    assert.equal(
      afterVersion.status,
      realVersion.status
    );

    assert.equal(
      afterVersion.isCurrent,
      realVersion.isCurrent
    );
  });

  console.log(
    'BE-04 BUSINESS ASSERTIONS PASSED'
  );

}catch(error){

  failure=true;

  console.error(

    'BE-04 FAILED:',

    error instanceof Error
      ? error.message
      : 'Unknown error'
  );

}finally{

  if(connected){

    try{

      await cleanupFixture();

      for(const u of identities){

        assert.match(
          u.email,
          /^sp-smoke-[a-f0-9-]{36}@example\.invalid$/
        );

        const found=await client.query(

          'SELECT id FROM users WHERE email=$1',

          [u.email]
        );

        if(!found.rowCount)continue;

        const id=found.rows[0].id;

        if(u.id&&id!==u.id){

          throw new Error(
            'Synthetic cleanup ID mismatch'
          );
        }

        const deleted=await client.query(

          'DELETE FROM users WHERE id=$1 AND email=$2',

          [id,u.email]
        );

        assert.equal(
          deleted.rowCount,1
        );

        u.cleaned=true;

        await saveReport();

        console.log(
          'PASS: Synthetic account removed'
        );
      }

    }catch{

      failure=true;

      console.error(
        'Cleanup failed. Inspect exact synthetic fixture: '+fixture
      );
    }
  }

  await client.end().catch(()=>{});
}

if(failure){

  process.exitCode=1;

}else{

  console.log(
    'BE-04 HTTP TESTS PASSED'
  );
}
