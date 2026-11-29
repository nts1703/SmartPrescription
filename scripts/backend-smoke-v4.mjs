import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {unlink,writeFile} from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import sharp from 'sharp';
const base=process.argv[2]||'http://127.0.0.1:3110';
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
const withOcr=process.argv.includes('--ocr');
const identities=[];
const reportPath=path.join('data','reports',`backend_v4_smoke_accounts_${randomUUID()}.json`);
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
  const me=await request('/api/me',200,{cookies});assert.equal(me.data.id,record.id);return {cookies,id:record.id};
}
let failure=false;
try{
  await client.connect();
  const resources=['users','drugs','ingredients','interactions','data-sources','data-versions','imports','reviews','feedback','audit-logs'];
  await request('/api/admin/users',401);
  const a=await account(),b=await account();
  for(const resource of resources) await request('/api/admin/'+resource,403,{cookies:a.cookies});
  const promoted=await client.query("UPDATE users SET role='ADMIN' WHERE id=$1 AND email=$2",[b.id,identities[1].email]);assert.equal(promoted.rowCount,1);
  for(const resource of resources){const res=await request('/api/admin/'+resource+'?limit=2',200,{cookies:b.cookies});assert.ok(Array.isArray(res.data.items));assert.ok(res.data.items.length<=2);assert.ok(Number.isInteger(res.data.total));if(resource==='users')assert.ok(res.data.items.every(u=>!('passwordHash' in u)));}
  await request('/api/admin/statistics',200,{cookies:b.cookies});
  await request('/api/admin/users?limit=1000',400,{cookies:b.cookies});
  await request('/api/admin/not-real',404,{cookies:b.cookies});
  const f=(await request('/api/feedback',201,{method:'POST',cookies:a.cookies,json:{category:'TEST',subject:'Synthetic test',content:'Synthetic feedback only'}})).data;
  const p='/api/admin/feedback/'+f.id;
  const input={status:'RESOLVED',response:'Synthetic reply',expectedUpdatedAt:f.updatedAt};
  await request(p,403,{method:'PATCH',cookies:a.cookies,json:input});
  await request(p,403,{method:'PATCH',cookies:b.cookies,json:input,headers:{Origin:'https://invalid.example'}});
  const result=(await request(p,200,{method:'PATCH',cookies:b.cookies,json:input})).data;assert.equal(result.status,'RESOLVED');
  await request(p,409,{method:'PATCH',cookies:b.cookies,json:input});
  const own=(await request('/api/feedback',200,{cookies:a.cookies})).data;assert.ok(own.items.some(x=>x.id===f.id&&x.status==='RESOLVED'));
  const other=(await request('/api/feedback',200,{cookies:b.cookies})).data;assert.ok(!other.items.some(x=>x.id===f.id));
  const logs=await client.query("SELECT count(*)::int AS n FROM audit_logs WHERE \"actorId\"=$1 AND \"entityId\"=$2 AND action='UPDATE_FEEDBACK'",[b.id,f.id]);assert.equal(logs.rows[0].n,1);
  console.log('BACKEND V4 SMOKE TEST PASSED');
}catch(e){failure=true;console.error('V4 SMOKE FAILED:',e instanceof Error?e.message:'Unknown error');}
finally{
  try{
    for(const u of identities){
      // Only exact randomly generated synthetic emails, and known IDs if available.
      const found=await client.query('SELECT id FROM users WHERE email=$1',[u.email]);
      if(!found.rows.length){u.cleaned=true;await saveReport();continue;}
      const id=found.rows[0].id;if(u.id&&id!==u.id)throw new Error('Synthetic cleanup ID mismatch');
      const images=await client.query('SELECT p."imageKey" FROM prescriptions p JOIN profiles f ON f.id=p."profileId" WHERE f."userId"=$1',[id]);
      await client.query('DELETE FROM audit_logs WHERE \"actorId\"=$1 AND action=$2',[id,'UPDATE_FEEDBACK']);
      await client.query('DELETE FROM feedbacks WHERE \"userId\"=$1',[id]);
      const deleted=await client.query('DELETE FROM users WHERE id=$1 AND email=$2',[id,u.email]);assert.equal(deleted.rowCount,1);
      for(const row of images.rows){const key=row.imageKey;if(typeof key==='string'&&/^[a-f0-9-]{36}\.jpg$/.test(key)){try{await unlink(path.join('data','private','prescription-images',key));}catch(e){if(e.code!=='ENOENT')throw e;}}}
      u.cleaned=true;await saveReport();console.log('Synthetic account and its test records removed.');
    }
  }catch{failure=true;console.error('CLEANUP FAILED: inspect synthetic sp-smoke-* accounts manually; do not delete other users.');}
  await client.end().catch(()=>{});
}
if(failure)process.exitCode=1;
