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



let failure=false;

function check(name,fn){

  fn();

  console.log('PASS: '+name);
}

async function createRx(
  account,
  profileId,
  title
){

  return (
    await request(
      '/api/prescriptions',
      201,
      {
        method:'POST',

        cookies:account.cookies,

        json:{
          profileId,
          title,
          prescriptionDate:'2026-11-20'
        }
      }
    )
  ).data;
}

async function confirmRx(
  account,
  rx,
  items
){

  const endpoint=
    '/api/prescriptions/'+rx.id;

  const updated=(
    await request(
      endpoint,
      200,
      {
        method:'PATCH',

        cookies:account.cookies,

        json:{
          revision:rx.revision,
          items
        }
      }
    )
  ).data;

  return (
    await request(
      endpoint+'/confirm',
      200,
      {
        method:'POST',

        cookies:account.cookies,

        json:{
          revision:updated.revision,
          reviewed:true
        }
      }
    )
  ).data;
}

try{

  await client.connect();

  const a=await account();
  const b=await account();

  for(const user of [a,b]){

    await request(
      '/api/me/consents',
      200,
      {
        method:'POST',

        cookies:user.cookies,

        json:terms
      }
    );
  }

  const profileA=(
    await request(
      '/api/profiles',
      200,
      {cookies:a.cookies}
    )
  ).data[0];

  const profileB=(
    await request(
      '/api/profiles',
      200,
      {cookies:b.cookies}
    )
  ).data[0];

  const rxA=await createRx(
    a,profileA.id,
    'Synthetic history Alpha'
  );

  const draft=await createRx(
    a,profileA.id,
    'Synthetic history Draft'
  );

  const rxB=await createRx(
    b,profileB.id,
    'Synthetic history Other'
  );

  const oldRx=await confirmRx(

    a,

    rxA,

    [

      {
        drugName:'Synthetic active',
        usageStatus:'ACTIVE'
      },

      {
        drugName:'Synthetic stopped',
        usageStatus:'STOPPED'
      },

      {
        drugName:'Synthetic completed',
        usageStatus:'COMPLETED'
      },

      {
        drugName:'Synthetic unknown',
        usageStatus:'UNKNOWN'
      }
    ]
  );

  await confirmRx(

    b,

    rxB,

    [{
      drugName:'Synthetic foreign active',
      usageStatus:'ACTIVE'
    }]
  );

  // ========================================
  // A. HISTORY AND SEARCH
  // ========================================

  const history='/api/prescriptions/history';

  await request(history,401);

  const list=(
    await request(
      history,
      200,
      {cookies:a.cookies}
    )
  ).data;

  check('Only confirmed owned history',()=>{

    assert.deepEqual(
      list.items.map(row=>row.id),
      [oldRx.id]
    );
  });

  const searched=(
    await request(
      history+'?q=Alpha',
      200,
      {cookies:a.cookies}
    )
  ).data;

  check('Search by title',()=>{

    assert.equal(
      searched.items.length,1
    );

    assert.equal(
      searched.items[0].id,
      oldRx.id
    );
  });

  const byDrug=(
    await request(
      history+'?q=Synthetic%20active',
      200,
      {cookies:a.cookies}
    )
  ).data;

  check('Search by medication name',()=>{

    assert.equal(
      byDrug.items.length,1
    );
  });

  const foreign=(
    await request(
      history+'?profileId='+profileB.id,
      200,
      {cookies:a.cookies}
    )
  ).data;

  check('Foreign profile history inaccessible',()=>{

    assert.equal(
      foreign.items.length,0
    );
  });

  const dateMatch=(
    await request(
      history+
        '?from=2026-11-01&to=2026-11-30',

      200,

      {cookies:a.cookies}
    )
  ).data;

  check('Date filter matches',()=>{

    assert.equal(
      dateMatch.items.length,1
    );
  });

  const dateMiss=(
    await request(
      history+
        '?from=2026-01-01&to=2026-01-31',

      200,

      {cookies:a.cookies}
    )
  ).data;

  check('Date filter excludes other dates',()=>{

    assert.equal(
      dateMiss.items.length,0
    );
  });

  await request(
    history+'?status=DRAFT',
    400,
    {cookies:a.cookies}
  );

  await request(
    history+'?from=2026-12-01&to=2026-01-01',
    400,
    {cookies:a.cookies}
  );

  await request(
    history+'?userId='+b.id,
    400,
    {cookies:a.cookies}
  );

  // ========================================
  // B. ACTIVE MEDICATIONS
  // ========================================

  const activeEndpoint=
    '/api/profiles/'+
    profileA.id+
    '/active-medications';

  const active=(
    await request(

      activeEndpoint,

      200,

      {cookies:a.cookies}
    )
  ).data;

  check('Only confirmed ACTIVE medication',()=>{

    assert.equal(
      active.items.length,1
    );

    assert.equal(
      active.items[0].usageStatus,
      'ACTIVE'
    );

    assert.equal(
      active.items[0].drugName,
      'Synthetic active'
    );
  });

  await request(
    activeEndpoint,
    404,
    {cookies:b.cookies}
  );

  // ========================================
  // C. HISTORICAL CONTEXT SELECTION
  // ========================================

  const current=await confirmRx(

    a,

    draft,

    [{
      drugName:'Synthetic current'
    }]
  );

  const endpoint=
    '/api/prescriptions/'+current.id;

  const selected=
    active.items[0].id;

  const stopped=oldRx.items.find(
    row=>row.usageStatus==='STOPPED'
  );

  assert.ok(stopped);

  await request(

    endpoint+'/analyze',

    409,

    {
      method:'POST',

      cookies:a.cookies,

      json:{

        revision:current.revision,

        contextItemIds:[stopped.id],

        acknowledgeDemo:true
      }
    }
  );

  const analysis=(
    await request(

      endpoint+'/analyze',

      201,

      {
        method:'POST',

        cookies:a.cookies,

        json:{

          revision:current.revision,

          contextItemIds:[selected],

          acknowledgeDemo:true
        }
      }
    )
  ).data;

  check('Verified result remains unknown',()=>{

    assert.equal(
      analysis.highestLevel,
      'UNKNOWN'
    );

    assert.equal(
      analysis.evaluatedPairs,0
    );
  });

  check('Selected context stored in snapshot',()=>{

    assert.deepEqual(

      analysis.inputSnapshot
        .selectedContextItemIds,

      [selected]
    );
  });

  check('Verified assessment available',()=>{

    assert.ok(
      analysis.resultSnapshot
        .verifiedAssessment
    );

    assert.equal(
      analysis.resultSnapshot
        .verifiedAssessment.highestLevel,

      'UNKNOWN'
    );
  });

  check('Dosage assessment available',()=>{

    const dosage=
      analysis.resultSnapshot
        .dosageAssessment;

    assert.ok(dosage);

    assert.equal(
      dosage.status,'UNKNOWN'
    );

    assert.equal(
      dosage.evaluated,false
    );
  });

  // ========================================
  // D. DELETE OWNED PRESCRIPTION
  // ========================================

  await request(

    endpoint,

    404,

    {
      method:'DELETE',

      cookies:b.cookies,

      json:{

        revision:current.revision,

        confirm:true
      }
    }
  );

  await request(

    endpoint,

    409,

    {
      method:'DELETE',

      cookies:a.cookies,

      json:{

        revision:current.revision+1,

        confirm:true
      }
    }
  );

  await request(

    endpoint,

    400,

    {
      method:'DELETE',

      cookies:a.cookies,

      json:{

        revision:current.revision,

        confirm:false
      }
    }
  );

  const deletion=(
    await request(

      endpoint,

      200,

      {
        method:'DELETE',

        cookies:a.cookies,

        json:{

          revision:current.revision,

          confirm:true
        }
      }
    )
  ).data;

  check('Prescription deletion successful',()=>{

    assert.equal(
      deletion.deleted,true
    );

    assert.equal(
      deletion.cleanupComplete,true
    );
  });

  await request(

    endpoint,

    404,

    {cookies:a.cookies}
  );

  const remaining=await client.query(`

    SELECT

      (SELECT count(*)::int
       FROM prescriptions
       WHERE id=$1) AS prescriptions,

      (SELECT count(*)::int
       FROM prescription_items
       WHERE "prescriptionId"=$1) AS items,

      (SELECT count(*)::int
       FROM analysis_results
       WHERE "prescriptionId"=$1) AS analyses,

      (SELECT count(*)::int
       FROM prescription_contexts
       WHERE "prescriptionId"=$1) AS contexts

  `,[current.id]);

  check('Prescription database cascade',()=>{

    assert.ok(

      Object.values(remaining.rows[0])
        .every(value=>value===0)
    );
  });

  await request(

    '/api/prescriptions/'+oldRx.id,

    200,

    {cookies:a.cookies}
  );

  await request(

    '/api/prescriptions/'+rxB.id,

    200,

    {cookies:b.cookies}
  );

  console.log(
    'BE-03 BUSINESS ASSERTIONS PASSED'
  );

}catch(error){

  failure=true;

  console.error(
    'BE-03 FAILED:',
    error instanceof Error
      ? error.message
      : 'Unknown error'
  );

}finally{

  try{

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
        'PASS: Synthetic account cleaned'
      );
    }

  }catch{

    failure=true;

    console.error(
      'Synthetic cleanup failed'
    );
  }

  await client.end().catch(()=>{});
}

if(failure){

  process.exitCode=1;

}else{

  console.log(
    'BE-03 HTTP TESTS PASSED'
  );
}
