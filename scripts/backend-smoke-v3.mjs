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
  const me=await request('/api/me',200,{cookies});assert.equal(me.data.id,record.id);

    await request('/api/me/consents',200,{
      method:'POST',
      cookies,
      json:{
        consentType:'TERMS',
        version:'sp-demo-v1',
        accepted:true
      }
    });

    await request('/api/me/consents',200,{
      method:'POST',
      cookies,
      json:{
        consentType:'IMAGE_STORAGE',
        version:'sp-demo-v1',
        accepted:true
      }
    });

    return {cookies,id:record.id};
}
let failure=false;
try{
  await client.connect();
  await request('/api/profiles',401);await request('/api/prescriptions',401);
  const a=await account(), b=await account();const cookies=a.cookies;
  const profile=(await request('/api/profiles',200,{cookies})).data[0];assert.ok(profile.id);
  const created=(await request('/api/prescriptions',201,{method:'POST',cookies,json:{profileId:profile.id,title:'Synthetic smoke prescription'}})).data;const p=`/api/prescriptions/${created.id}`;
  assert.equal(created.status,'DRAFT');assert.equal(created.revision,1);
  await request(p,404,{cookies:b.cookies});await request('/api/prescriptions',404,{method:'POST',cookies:b.cookies,json:{profileId:profile.id}});
  await request('/api/admin/statistics',403,{cookies});
  await request(p+'/confirm',400,{method:'POST',cookies,json:{revision:1,reviewed:true}});
  await request(p+'/analyze',401,{method:'POST',json:{revision:1,acknowledgeDemo:true}});
  await request(p+'/analyze',409,{method:'POST',cookies,json:{revision:1,acknowledgeDemo:true}});
  await request(p+'/analyze',404,{method:'POST',cookies:b.cookies,json:{revision:1,acknowledgeDemo:true}});
  // Select an actual imported interaction and two candidate-linked products, not fabricated records.
  const pair=await client.query(`WITH mapped AS MATERIALIZED (
    SELECT DISTINCT ON (a."ingredientId") a."ingredientId" AS target, d.id, d.name
    FROM active_ingredient_aliases a JOIN active_ingredients i ON split_part(a."sourceLocator",'; DDInter:',1) = 'DAV candidate:'||i.code
    JOIN drug_ingredients l ON l."ingredientId"=i.id JOIN drugs d ON d.id=l."drugId"
    JOIN active_ingredients t ON t.id=a."ingredientId" AND t."dataVersionId"=d."dataVersionId"
    WHERE a."aliasType" IN ('DAV_EXACT_NAME','DAV_ALIAS_CANDIDATE','DAV_CURATED_ALIAS_CANDIDATE') AND d."isActive" AND t."ddinterId" IS NOT NULL
    ORDER BY a."ingredientId",d.id
  ) SELECT x.id AS a,x.name AS an,y.id AS b,y.name AS bn FROM drug_interactions j JOIN mapped x ON x.target=j."ingredientAId" JOIN mapped y ON y.target=j."ingredientBId" WHERE j.level='RED' AND j.evidence='INTERACTION_FOUND' AND x.id<>y.id LIMIT 1`);
  assert.ok(pair.rows.length,'No candidate pair available');const d=pair.rows[0];
  const patched=(await request(p,200,{method:'PATCH',cookies,json:{revision:1,items:[{drugId:d.a,drugName:d.an},{drugId:d.b,drugName:d.bn},{drugId:d.a,drugName:d.an},{drugName:'Synthetic unknown'}]}})).data;
  const confirmed=(await request(p+'/confirm',200,{method:'POST',cookies,json:{revision:patched.revision,reviewed:true}})).data;
  const payload={revision:confirmed.revision,acknowledgeDemo:true};
  await request(p+'/analyze',403,{method:'POST',cookies,json:payload,headers:{Origin:'https://invalid.example'}});
  const result=(await request(p+'/analyze',201,{method:'POST',cookies,json:payload})).data;
  assert.equal(result.highestLevel,'UNKNOWN');assert.equal(result.evaluatedPairs,0);assert.equal(result.resultSnapshot.clinicalVerified,false);
  assert.equal(result.engineVersion,'candidate-v3.2');
   assert.equal(result.resultSnapshot.highestCandidateLevel,'RED');
   assert.equal(result.resultSnapshot.highestVerifiedLevel,'UNKNOWN');
   assert.equal(result.resultSnapshot.verifiedPairs,0);
   assert.equal(result.unknownPairs,result.totalPairs);
   assert.ok(result.alerts.every(a=>a.level==='UNKNOWN'));
   assert.ok(result.alerts.some(a=>
     a.type==='INTERACTION' &&
     a.level==='UNKNOWN' &&
     a.evidenceSnapshot?.candidateLevel==='RED' &&
     a.evidenceSnapshot?.clinicalVerified===false &&
     a.evidenceSnapshot?.sourceSeverity?.toLowerCase()==='major'
   ));assert.ok(result.alerts.some(a=>a.type==='DUPLICATE_INGREDIENT'));assert.ok(result.alerts.some(a=>a.type==='UNKNOWN_DRUG'));
  await request(p+'/analyze',404,{cookies:b.cookies});
  const latest=(await request(p+'/analyze',200,{cookies})).data;
   assert.equal(latest.stale,false);
   assert.equal(latest.id,result.id);
   assert.equal(latest.highestLevel,'UNKNOWN');
   assert.ok(latest.alerts.every(a=>a.level==='UNKNOWN'));
   assert.equal(latest.resultSnapshot.clinicalVerified,false);
  await request(p,200,{method:'PATCH',cookies,json:{revision:confirmed.revision,items:[{drugName:'Synthetic edited row'}]}});
  assert.equal((await request(p+'/analyze',200,{cookies})).data.stale,true);
     await request(p+'/analyze',409,{
     method:'POST',
     cookies,
     json:payload
   });

   console.log('PASS: Edited prescription requires confirmation again');
   console.log('BACKEND V3.1 SMOKE TEST PASSED');

}catch(e){failure=true;console.error('V3 SMOKE FAILED:',e instanceof Error?e.message:'Unknown error');}
finally{
  try{
    for(const u of identities){
      // Only exact randomly generated synthetic emails, and known IDs if available.
      const found=await client.query('SELECT id FROM users WHERE email=$1',[u.email]);
      if(!found.rows.length){u.cleaned=true;await saveReport();continue;}
      const id=found.rows[0].id;if(u.id&&id!==u.id)throw new Error('Synthetic cleanup ID mismatch');
      const images=await client.query('SELECT p."imageKey" FROM prescriptions p JOIN profiles f ON f.id=p."profileId" WHERE f."userId"=$1',[id]);
      const deleted=await client.query('DELETE FROM users WHERE id=$1 AND email=$2',[id,u.email]);assert.equal(deleted.rowCount,1);
      for(const row of images.rows){const key=row.imageKey;if(typeof key==='string'&&/^[a-f0-9-]{36}\.jpg$/.test(key)){try{await unlink(path.join('data','private','prescription-images',key));}catch(e){if(e.code!=='ENOENT')throw e;}}}
      u.cleaned=true;await saveReport();console.log('Synthetic account and its test records removed.');
    }
  }catch{failure=true;console.error('CLEANUP FAILED: inspect synthetic sp-smoke-* accounts manually; do not delete other users.');}
  await client.end().catch(()=>{});
}
if(failure)process.exitCode=1;
