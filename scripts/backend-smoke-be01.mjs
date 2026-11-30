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

try{

  await client.connect();

  // ========================================
  // A. Profile ownership
  // ========================================

  const a=await account();
  const b=await account();

  const profile=(
    await request(
      '/api/profiles',
      200,
      {cookies:a.cookies}
    )
  ).data[0];

  const p='/api/profiles/'+profile.id;

  await request(p,200,{
    cookies:a.cookies
  });

  await request(p,404,{
    cookies:b.cookies
  });

  await request(p,404,{
    method:'PATCH',
    cookies:b.cookies,
    json:{name:'Forbidden change'}
  });

  await request(p,404,{
    method:'DELETE',
    cookies:b.cookies
  });

  const changed=await request(p,200,{
    method:'PATCH',
    cookies:a.cookies,
    json:{name:'Synthetic updated profile'}
  });

  assert.equal(
    changed.data.name,
    'Synthetic updated profile'
  );

  // ========================================
  // B. Consent
  // ========================================

  const consent='/api/me/consents';

  const initial=await request(
    consent,200,
    {cookies:a.cookies}
  );

  assert.equal(
    initial.data.termsAccepted,
    false
  );

  await request(consent,400,{
    method:'POST',
    cookies:a.cookies,
    json:{
      ...terms,
      version:'obsolete'
    }
  });

  await request(consent,403,{
    method:'POST',
    cookies:a.cookies,
    headers:{
      Origin:'https://invalid.example'
    },
    json:terms
  });

  const accepted=await request(
    consent,200,{
      method:'POST',
      cookies:a.cookies,
      json:terms
    }
  );

  assert.equal(
    accepted.data.termsAccepted,
    true
  );

  await request(consent,200,{
    method:'POST',
    cookies:a.cookies,
    json:{
      ...terms,
      consentType:'IMAGE_STORAGE'
    }
  });

  const withdrawn=await request(
    consent,200,{
      method:'POST',
      cookies:a.cookies,
      json:{
        ...terms,
        consentType:'IMAGE_STORAGE',
        accepted:false
      }
    }
  );

  assert.equal(
    withdrawn.data.imageStorageAccepted,
    false
  );

  // ========================================
  // C. Guest isolation
  // ========================================

  const guestA=await startGuest();
  const guestB=await startGuest();

  const collection='/api/guest/prescriptions';

  await request(collection,401);

  await request(collection,403,{
    cookies:guestA
  });

  await acceptGuest(guestA);
  await acceptGuest(guestB);

  const guestRx=(
    await request(collection,201,{
      method:'POST',
      cookies:guestA,
      json:{title:'Synthetic guest prescription'}
    })
  ).data;

  const guestPath=collection+'/'+guestRx.id;

  await request(guestPath,404,{
    cookies:guestB
  });

  await request(guestPath,404,{
    method:'PATCH',
    cookies:guestB,

    json:{
      revision:1,
      items:[],
      title:'Forbidden guest change'
    }
  });

  await request(
    '/api/prescriptions/'+guestRx.id,
    404,
    {cookies:a.cookies}
  );

  const updated=(
    await request(guestPath,200,{
      method:'PATCH',
      cookies:guestA,
      json:{
        revision:1,
        items:[
          {
            drugName:'Synthetic unknown drug'
          }
        ]
      }
    })
  ).data;

  await request(
    guestPath+'/analyze',
    409,
    {
      method:'POST',
      cookies:guestA,
      json:{
        revision:updated.revision,
        acknowledgeDemo:true
      }
    }
  );

  const confirmed=(
    await request(
      guestPath+'/confirm',
      200,
      {
        method:'POST',
        cookies:guestA,
        json:{
          revision:updated.revision,
          reviewed:true
        }
      }
    )
  ).data;

  await request(
    guestPath+'/analyze',
    400,
    {
      method:'POST',
      cookies:guestA,
      json:{
        revision:confirmed.revision,
        contextItemIds:['synthetic-context'],
        acknowledgeDemo:true
      }
    }
  );

  const result=(
    await request(
      guestPath+'/analyze',
      201,
      {
        method:'POST',
        cookies:guestA,
        json:{
          revision:confirmed.revision,
          acknowledgeDemo:true
        }
      }
    )
  ).data;

  assert.equal(
    result.highestLevel,
    'UNKNOWN'
  );

  await request(
    guestPath+'/analyze',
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

  await request(
    guestPath,
    401,
    {cookies:guestA}
  );

  const removed=await client.query(`
    SELECT count(*)::int AS total
    FROM public.prescriptions
    WHERE id=$1
  `,[guestRx.id]);

  assert.equal(
    removed.rows[0].total,
    0
  );

  console.log('PASS: Guest deletion cascade');

  // ========================================
  // D. Password reset
  // ========================================

  await request(
    '/api/auth/forgot-password',
    202,
    {
      method:'POST',
      json:{email:a.email}
    }
  );

  const tokenRows=await client.query(`
    SELECT "tokenHash"
    FROM public.password_reset_tokens

    WHERE "userId"=$1
      AND "usedAt" IS NULL

    ORDER BY "createdAt" DESC
    LIMIT 1
  `,[a.id]);

  assert.equal(
    tokenRows.rowCount,
    1
  );

  const hash=tokenRows.rows[0].tokenHash;

  assert.match(hash,/^[a-f0-9]{64}$/);

  const outbox=JSON.parse(
    await readFile(
      path.join(
        'data',
        'private',
        'reset-test-outbox',
        hash+'.json'
      ),
      'utf8'
    )
  );

  assert.equal(outbox.email,a.email);

  assert.equal(
    createHash('sha256')
      .update(outbox.token)
      .digest('hex'),
    hash
  );

  const newPassword=
    randomBytes(24).toString('base64url');

  await request(
    '/api/auth/reset-password',
    200,
    {
      method:'POST',
      json:{
        token:outbox.token,
        password:newPassword
      }
    }
  );

  await request(
    '/api/auth/reset-password',
    400,
    {
      method:'POST',
      json:{
        token:outbox.token,
        password:newPassword
      }
    }
  );

  await request('/api/me',401,{
    cookies:a.cookies
  });

  const oldLogin=await login(
    a.email,
    a.password
  );

  await request('/api/me',401,{
    cookies:oldLogin
  });

  const newCookies=await login(
    a.email,
    newPassword
  );

  await request('/api/me',200,{
    cookies:newCookies
  });

  // ========================================
  // E. Account deletion
  // ========================================

  await request('/api/me',403,{
    method:'DELETE',
    cookies:newCookies,
    json:{
      password:'incorrect-password',
      confirm:true
    }
  });

  const deleted=await request(
    '/api/me',
    200,
    {
      method:'DELETE',
      cookies:newCookies,
      json:{
        password:newPassword,
        confirm:true
      }
    }
  );

  assert.equal(
    deleted.data.deleted,
    true
  );

  assert.equal(
    deleted.data.cleanupComplete,
    true
  );

  await request('/api/me',401,{
    cookies:newCookies
  });

  const accountRows=await client.query(`
    SELECT
      (SELECT count(*)::int
       FROM users WHERE id=$1) AS users,

      (SELECT count(*)::int
       FROM profiles WHERE "userId"=$1) AS profiles,

      (SELECT count(*)::int
       FROM consents WHERE "userId"=$1) AS consents,

      (SELECT count(*)::int
       FROM password_reset_tokens
       WHERE "userId"=$1) AS tokens
  `,[a.id]);

  assert.ok(
    Object.values(accountRows.rows[0])
      .every(value=>value===0)
  );

  await request('/api/me',200,{
    cookies:b.cookies
  });

  console.log('PASS: Account deletion cascade');
  console.log('BE-01 HTTP TESTS PASSED');

}catch(error){

  failure=true;

  // Do not print tokens, passwords,
  // raw request payloads or SQL errors.

  console.error(
    'BE-01 HTTP TEST FAILED:',
    error.code || error.message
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
        'Guest test cleanup failed'
      );
    }
  }

  try{

    for(const u of identities){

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

      const hashes=await client.query(`
        SELECT "tokenHash"
        FROM password_reset_tokens
        WHERE "userId"=$1
      `,[id]);

      await client.query(
        'DELETE FROM feedbacks WHERE "userId"=$1',
        [id]
      );

      await client.query(
        'DELETE FROM users WHERE id=$1 AND email=$2',
        [id,u.email]
      );

      for(const row of hashes.rows){

        if(/^[a-f0-9]{64}$/.test(row.tokenHash)){

          await unlink(path.join(
            'data',
            'private',
            'reset-test-outbox',
            row.tokenHash+'.json'
          )).catch(error=>{

            if(error.code!=='ENOENT')throw error;
          });
        }
      }
    }

  }catch{

    failure=true;

    console.error(
      'Synthetic account cleanup failed'
    );
  }

  await client.end().catch(()=>{});
}

if(failure)process.exitCode=1;
