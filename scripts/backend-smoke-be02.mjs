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
// BE-02 OCR Integration Tests
// ========================================

let failure=false;

const timings=[];

function check(name,fn){

  fn();

  console.log('PASS: '+name);
}

async function upload(
  endpoint,
  revision,
  image,
  status,
  cookies,
  contentType='image/png',
  replace=false
){

  const start=performance.now();

  const result=await request(
    endpoint+
      '/ocr?revision='+revision+
      (replace?'&replace=1':''),
    status,
    {
      method:'POST',
      cookies,
      body:image,

      headers:{
        'Content-Type':contentType,
        'x-demo-data':'1'
      },

      timeout:240000
    }
  );

  if(status===200){

    timings.push({
      totalMs:Math.round(
        performance.now()-start
      ),

      processingMs:
        result.data.ocr?.processingMs??null
    });
  }

  return result;
}

async function blankImage(
  width,
  height,
  background='#ffffff'
){

  return sharp({
    create:{
      width,
      height,
      channels:3,
      background
    }
  }).png().toBuffer();
}

async function syntheticPrescription(){

  const svg=Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg"
         width="1800" height="1200">

      <rect width="1800"
            height="1200"
            fill="white"/>

      <g fill="black"
         font-family="Arial, sans-serif">

        <text x="80" y="110"
              font-size="52"
              font-weight="bold">
          SYNTHETIC OCR TEST
        </text>

        <text x="80" y="195"
              font-size="30">
          TEST DATA ONLY - NOT A PRESCRIPTION
        </text>

        <text x="80" y="360"
              font-size="48">
          1. Paracetamol 500 mg
        </text>

        <text x="80" y="540"
              font-size="48">
          2. Amoxicillin 250 mg
        </text>

        <text x="80" y="720"
              font-size="48">
          3. SyntheticUnknown 100 mg
        </text>

        <text x="80" y="950"
              font-size="30">
          Generated software test fixture
        </text>

      </g>
    </svg>
  `);

  return sharp(svg).png().toBuffer();
}

function validateOcr(
  data,
  previousRevision
){

  check('Revision incremented',()=>{

    assert.equal(
      data.revision,
      previousRevision+1
    );
  });

  check('Prescription remains DRAFT',()=>{

    assert.equal(data.status,'DRAFT');
    assert.equal(data.confirmedAt,null);
    assert.equal(data.confirmedRevision,null);
  });

  check('OCR result completed',()=>{

    assert.ok(data.ocr);
    assert.equal(data.ocr.status,'COMPLETED');
  });

  check('Raw OCR text preserved',()=>{

    assert.ok(
      typeof data.ocr.rawText==='string'
    );

    assert.ok(
      data.ocr.rawText.trim().length>0
    );
  });

  const fields=data.ocr.extractedFields;

  check('Extracted fields available',()=>{

    assert.ok(fields);
    assert.equal(fields.requiresReview,true);

    assert.ok(
      Array.isArray(fields.suggestions)
    );

    assert.ok(
      fields.suggestions.length>0
    );
  });

  check('Draft items created',()=>{

    assert.ok(
      Array.isArray(data.items)
    );

    assert.ok(data.items.length>0);
  });

  check('No automatic confirmation',()=>{

    for(const item of data.items){

      assert.equal(item.isConfirmed,false);
      assert.equal(item.drugId,null);
      assert.equal(item.matchStatus,'UNMATCHED');
    }
  });

  check('Top three matching enforced',()=>{

    for(const row of fields.suggestions){

      assert.ok(
        Array.isArray(row.candidates)
      );

      assert.ok(
        row.candidates.length<=3
      );

      assert.equal(
        row.candidateCount,
        row.candidates.length
      );

      assert.equal(
        new Set(
          row.candidates.map(x=>x.id)
        ).size,
        row.candidates.length
      );
    }
  });

  check('Per-line OCR metadata available',()=>{

    for(const row of fields.suggestions){

      assert.ok(row.parsedFields);

      assert.equal(
        row.parsedFields.rawText,
        row.raw
      );

      assert.equal(
        row.parsedFields.requiresReview,
        true
      );
    }
  });

  check('No conflicting strength candidate',()=>{

    for(const row of fields.suggestions){

      for(const candidate of row.candidates){

        assert.ok([
          'COMPATIBLE',
          'UNKNOWN'
        ].includes(
          candidate.strengthComparison
        ));
      }
    }
  });

  check('At least one strength recognized',()=>{

    assert.ok(
      data.items.some(
        item=>typeof item.strengthText==='string'
          && item.strengthText.length>0
      )
    );
  });

  check('No fabricated dosage',()=>{

    for(const item of data.items){

      assert.equal(item.dosePerIntake,null);
      assert.equal(item.frequencyPerDay,null);
      assert.equal(item.durationDays,null);
    }
  });

  console.log(
    'OCR SUMMARY:',
    JSON.stringify({
      revision:data.revision,
      itemCount:data.items.length,
      suggestionCount:fields.suggestions.length,

      totalCandidates:
        fields.suggestions.reduce(
          (sum,row)=>sum+row.candidates.length,
          0
        ),

      excludedStrengthCandidates:
        fields.suggestions.reduce(
          (sum,row)=>
            sum+(row.excludedStrengthCandidates??0),
          0
        ),

      processingMs:data.ocr.processingMs,
      confidence:data.ocr.confidence
    })
  );
}

async function verifyDatabase(rxId,retainImage){

  const result=await client.query(`
    SELECT
      p."imageKey",
      p.revision,

      o.status AS "ocrStatus",
      o."rawText",
      o."imageQuality",
      o."extractedFields"

    FROM prescriptions p

    JOIN LATERAL (

      SELECT *
      FROM ocr_results

      WHERE "prescriptionId"=p.id

      ORDER BY "createdAt" DESC,id DESC

      LIMIT 1

    ) o ON true

    WHERE p.id=$1
  `,[rxId]);

  check('OCR persisted in database',()=>{

    assert.equal(result.rowCount,1);

    const row=result.rows[0];

    assert.equal(
      row.ocrStatus,
      'COMPLETED'
    );

    assert.ok(row.rawText);
    assert.ok(row.extractedFields);

    assert.equal(
      row.imageQuality.accepted,
      true
    );

    assert.equal(
      row.imageQuality.policyVersion,
      'IMAGE_QUALITY_V1'
    );

    if(retainImage){

      assert.match(
        row.imageKey,
        /^[a-f0-9-]{36}\.jpg$/
      );

    }else{

      assert.equal(row.imageKey,null);
    }
  });
}

try{

  await client.connect();

  const a=await account();

  const profiles=(
    await request(
      '/api/profiles',
      200,
      {cookies:a.cookies}
    )
  ).data;

  assert.ok(profiles.length>0);

  const rx=(
    await request(
      '/api/prescriptions',
      201,
      {
        method:'POST',
        cookies:a.cookies,

        json:{
          profileId:profiles[0].id,
          title:'Synthetic OCR test'
        }
      }
    )
  ).data;

  const endpoint=
    '/api/prescriptions/'+rx.id;

  const image=await syntheticPrescription();

  const small=await blankImage(
    100,100
  );

  const blank=await blankImage(
    1000,800
  );

  const invalid=Buffer.from(
    'invalid image bytes'
  );

  // ========================================
  // A. Authentication and consent
  // ========================================

  await upload(
    endpoint,1,image,401
  );

  await upload(
    endpoint,1,image,403,a.cookies
  );

  await request(
    '/api/me/consents',
    200,
    {
      method:'POST',
      cookies:a.cookies,
      json:terms
    }
  );

  // ========================================
  // B. Image validation
  // ========================================

  await upload(
    endpoint,1,image,415,
    a.cookies,'application/octet-stream'
  );

  const smallResult=await upload(
    endpoint,1,small,422,a.cookies
  );

  check('Small image rejection reason',()=>{

    assert.equal(
      smallResult.error.code,
      'IMAGE_QUALITY_REJECTED'
    );

    assert.match(
      smallResult.error.message,
      /IMAGE_TOO_SMALL/
    );
  });

  const blankResult=await upload(
    endpoint,1,blank,422,a.cookies
  );

  check('Blank image rejection reason',()=>{

    assert.equal(
      blankResult.error.code,
      'IMAGE_QUALITY_REJECTED'
    );

    assert.match(
      blankResult.error.message,
      /LOW_CONTRAST/
    );
  });

  const badResult=await upload(
    endpoint,1,invalid,422,a.cookies
  );

  check('Invalid image rejection reason',()=>{

    assert.equal(
      badResult.error.code,
      'IMAGE_QUALITY_REJECTED'
    );
  });

  const before=(
    await request(
      endpoint,
      200,
      {cookies:a.cookies}
    )
  ).data;

  check('Rejected images do not modify draft',()=>{

    assert.equal(before.revision,1);
    assert.equal(before.items.length,0);
    assert.equal(before.imageUrl,null);
  });

  // ========================================
  // C. Valid OCR without image consent
  // ========================================

  const recognized=(
    await upload(
      endpoint,
      1,
      image,
      200,
      a.cookies
    )
  ).data;

  validateOcr(recognized,1);

  check('Image not retained without consent',()=>{

    assert.equal(
      recognized.imageUrl,
      null
    );
  });

  await verifyDatabase(
    rx.id,false
  );

  await request(
    endpoint+'/image',
    403,
    {cookies:a.cookies}
  );

  // ========================================
  // D. Guest OCR
  // ========================================

  const guestA=await startGuest();
  const guestB=await startGuest();

  await acceptGuest(guestA);
  await acceptGuest(guestB);

  const guestRx=(
    await request(
      '/api/guest/prescriptions',
      201,
      {
        method:'POST',
        cookies:guestA,

        json:{
          title:'Synthetic guest OCR'
        }
      }
    )
  ).data;

  const guestEndpoint=
    '/api/guest/prescriptions/'+guestRx.id;

  await upload(
    guestEndpoint,
    1,image,404,guestB
  );

  const guestResult=(
    await upload(
      guestEndpoint,
      1,image,200,guestA
    )
  ).data;

  validateOcr(guestResult,1);

  check('Guest image not retained',()=>{

    assert.equal(
      guestResult.imageUrl,
      null
    );
  });

  await verifyDatabase(
    guestRx.id,false
  );

  await request(
    guestEndpoint,
    404,
    {cookies:guestB}
  );

  await request(
    '/api/guest/session',
    200,
    {
      method:'DELETE',
      cookies:guestA
    }
  );

  const deleted=await client.query(`
    SELECT

      (SELECT count(*)::int
       FROM prescriptions
       WHERE id=$1) AS prescriptions,

      (SELECT count(*)::int
       FROM prescription_items
       WHERE "prescriptionId"=$1) AS items,

      (SELECT count(*)::int
       FROM ocr_results
       WHERE "prescriptionId"=$1) AS ocr

  `,[guestRx.id]);

  check('Guest OCR cascade deletion',()=>{

    assert.ok(
      Object.values(deleted.rows[0])
        .every(value=>value===0)
    );
  });

  // ========================================
  // E. Performance observation
  // ========================================

  console.log(
    'OCR TIMINGS:',
    JSON.stringify(timings,null,2)
  );

  console.log(
    'NOTE: Smoke timings are not NFR certification'
  );

  console.log('BE-02 OCR ASSERTIONS PASSED');

}catch(error){

  failure=true;

  console.error(
    'BE-02 OCR TEST FAILED:',
    error instanceof Error
      ? error.message
      : 'Unknown error'
  );

}finally{

  for(const cookies of guestCookies){

    try{

      await request(
        '/api/guest/session',
        200,
        {
          method:'DELETE',
          cookies
        }
      );

    }catch{

      failure=true;

      console.error(
        'Guest cleanup failed'
      );
    }
  }

  try{

    for(const user of identities){

      assert.match(
        user.email,
        /^sp-smoke-[a-f0-9-]{36}@example\.invalid$/
      );

      const found=await client.query(
        'SELECT id FROM users WHERE email=$1',
        [user.email]
      );

      if(!found.rowCount)continue;

      const id=found.rows[0].id;

      if(user.id&&id!==user.id){

        throw new Error(
          'Synthetic cleanup identity mismatch'
        );
      }

      const images=await client.query(`
        SELECT p."imageKey"
        FROM prescriptions p

        JOIN profiles f
          ON f.id=p."profileId"

        WHERE f."userId"=$1
      `,[id]);

      const deleted=await client.query(
        'DELETE FROM users WHERE id=$1 AND email=$2',
        [id,user.email]
      );

      assert.equal(deleted.rowCount,1);

      for(const row of images.rows){

        const key=row.imageKey;

        if(
          typeof key==='string'&&
          /^[a-f0-9-]{36}\.jpg$/.test(key)
        ){

          await unlink(path.join(
            'data',
            'private',
            'prescription-images',
            key
          )).catch(error=>{

            if(error.code!=='ENOENT'){
              throw error;
            }
          });
        }
      }

      user.cleaned=true;

      await saveReport();

      console.log(
        'PASS: Synthetic account removed'
      );
    }

  }catch{

    failure=true;

    console.error(
      'Synthetic account cleanup failed'
    );
  }

  await client.end().catch(()=>{});
}

if(failure){

  process.exitCode=1;

}else{

  console.log(
    'BE-02 OCR HTTP TESTS PASSED'
  );
}
