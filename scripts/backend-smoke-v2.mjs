import { performance as v5Clock } from 'node:perf_hooks';
import { mkdirSync as v5Mkdir, writeFileSync as v5Write } from 'node:fs';
import { join as v5Join } from 'node:path';

const v5Timings = [];

const v5OriginalFetch = globalThis.fetch;

globalThis.fetch = async (...args) => {

    const started = v5Clock.now();

    const response = await v5OriginalFetch(...args);

    const input = args[0];

    const url = new URL(
        typeof input === 'string'
            ? input
            : input instanceof URL
                ? input.href
                : input.url
    );

    if(
        url.hostname === '127.0.0.1' ||
        url.hostname === 'localhost'
    ){

        v5Timings.push({

            method:
                args[1]?.method ??
                input?.method ??
                'GET',

            route:url.pathname.replace(
                /\/[a-z0-9]{20,}(?=\/|$)/gi,
                '/:id'
            ),

            status:response.status,

            responseHeadersMs:Number(
                (v5Clock.now()-started).toFixed(2)
            )
        });
    }

    return response;
};

process.on('exit', code=>{

    try{

        const output = v5Join(
            process.cwd(),
            'data',
            'evaluation',
            'results',
            'api_v56_' +
            new Date().toISOString()
                .replace(/[:.]/g,'-')
        );

        v5Mkdir(output,{recursive:true});

        const times=v5Timings
            .map(row=>row.responseHeadersMs)
            .sort((a,b)=>a-b);

        const report={

            exitCode:code,

            requestCount:times.length,

            averageMs:times.length
                ? times.reduce((a,b)=>a+b,0) /
                    times.length
                : null,

            p95Ms:times.length
                ? times[Math.ceil(times.length*0.95)-1]
                : null,

            requests:v5Timings,

            measurement:
                'Sequential development smoke test; time to response headers; not a load test'
        };

        v5Write(
            v5Join(output,'api_summary.json'),
            JSON.stringify(report,null,2)
        );

        console.log(
            '\n========== API LATENCY V5.6 =========='
        );

        console.table(v5Timings);

        console.log(
            'Average response headers ms:',
            report.averageMs
        );

        console.log(
            'P95 response headers ms:',
            report.p95Ms
        );

        console.log(
            'API REPORT:',
            output
        );

    }catch(error){

        console.error(
            'API REPORT ERROR:',
            error.message
        );

        process.exitCode=1;
    }
});

import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {unlink,writeFile} from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import sharp from 'sharp';
const base=process.argv[2]||'http://127.0.0.1:3108';
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
const withOcr=process.argv.includes('--ocr');
const identities=[];
const reportPath=path.join('data','reports',`backend_v2_smoke_accounts_${randomUUID()}.json`);
const saveReport=()=>writeFile(reportPath,JSON.stringify({syntheticOnly:true,identities},null,2));
const url=new URL(process.env.DATABASE_URL||'');if(url.hostname.endsWith('.neon.tech'))url.searchParams.set('sslmode','verify-full');
const client=new pg.Client({connectionString:url.toString()});
function jar(){return new Map();}
async function request(p,status,{method='GET',json,body,headers={},cookies,timeout=30000,raw=false}={}){
  const h={...headers}; if(cookies?.size)h.Cookie=[...cookies].map(([k,v])=>`${k}=${v}`).join('; ');
  if(json!==undefined){h['Content-Type']='application/json';body=JSON.stringify(json);}
  if(method!=='GET')h.Origin=base;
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
  let current=created;
  if(withOcr){
    const png=await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="850"><rect width="100%" height="100%" fill="white"/><g font-family="Arial, sans-serif" font-size="56" fill="black"><text x="60" y="100">SYNTHETIC OCR TEST</text><text x="60" y="260">1. Paracetamol 500 mg</text><text x="60" y="400">2. Ibuprofen 200 mg</text></g></svg>')).rotate(7,{background:'#ffffff'}).png().toBuffer();
    const result=await request(p+'/ocr?revision=1',200,{method:'POST',cookies,body:png,headers:{'Content-Type':'image/png','X-Demo-Data':'1'},timeout:220000});current=result.data;
    assert.equal(current.revision,2);assert.equal(current.ocr.status,'COMPLETED');assert.ok(current.ocr.rawText.trim().length>0);
    console.log('V5.3.2 OCR TEXT:',current.ocr.rawText);
    assert.match(current.ocr.rawText,/Paracetamol/i,'Rotated OCR missed Paracetamol');
    assert.match(current.ocr.rawText,/Ibuprofen/i,'Rotated OCR missed Ibuprofen');
    console.log('V5.3.2 ROTATED OCR ASSERTIONS PASSED');assert.ok(current.imageUrl);
    const image=await request(current.imageUrl,200,{cookies,raw:true});assert.equal(image.headers.get('content-type'),'image/jpeg');await image.arrayBuffer();
    await request(current.imageUrl,404,{cookies:b.cookies});
    console.log('OCR engine smoke passed (nonempty synthetic text, not accuracy benchmark).');
  }
  const revision=current.revision;
  const patched=(await request(p,200,{method:'PATCH',cookies,json:{revision,items:[{drugName:'Synthetic test row'}]}})).data;
  assert.equal(patched.revision,revision+1);assert.equal(patched.items[0].matchStatus,'UNMATCHED');
  await request(p,409,{method:'PATCH',cookies,json:{revision,items:[]}});
  const confirmed=(await request(p+'/confirm',200,{method:'POST',cookies,json:{revision:patched.revision,reviewed:true}})).data;
  assert.equal(confirmed.status,'CONFIRMED');assert.equal(confirmed.confirmedRevision,confirmed.revision);assert.equal(confirmed.items[0].isConfirmed,true);
  const edited=(await request(p,200,{method:'PATCH',cookies,json:{revision:confirmed.revision,items:[{drugName:'Synthetic edited row'}]}})).data;
  assert.equal(edited.status,'DRAFT');assert.equal(edited.confirmedRevision,null);assert.equal(edited.items[0].isConfirmed,false);
  const list=await request('/api/prescriptions',200,{cookies});assert.equal(list.data.items.length,1);
  console.log('BACKEND V2 SMOKE TEST PASSED'+(withOcr?' (including real OCR).':' (OCR skipped).'));
}catch(e){failure=true;console.error('V2 SMOKE FAILED:',e instanceof Error?e.message:'Unknown error');}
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
