import fs from 'node:fs';
import dotenv from 'dotenv';
import assert from 'node:assert/strict';

export const BOOTSTRAP_HOST=
  'ep-purple-voice-biakhr7y.c-5.ap-southeast-1.aws.neon.tech';

export function bootstrapUrl(){

  const url=new URL(
    process.env.BOOTSTRAP_DATABASE_URL||''
  );

  assert.equal(
    url.protocol,
    'postgresql:'
  );

  assert.equal(
    url.hostname,
    BOOTSTRAP_HOST
  );

  assert.equal(
    decodeURIComponent(url.pathname),
    '/bootstrap_v2'
  );

  assert.ok(
    !url.hostname.includes('-pooler')
  );

  const existing=[];

  for(const file of ['.env','.env.local']){

    if(fs.existsSync(file)){

      const value=dotenv.parse(
        fs.readFileSync(file)
      ).DATABASE_URL;

      if(value)existing.push(value);
    }
  }

  assert.ok(
    existing.length>0,
    'Existing environment not identified'
  );

  for(const value of existing){

    assert.notEqual(

      new URL(value).hostname
        .replace('-pooler.','.'),

      BOOTSTRAP_HOST
    );
  }

  assert.notEqual(

    url.hostname,

    'ep-calm-fog-biuo53dx.c-5.ap-southeast-1.aws.neon.tech'
  );

  url.searchParams.delete(
    'uselibpqcompat'
  );

  url.searchParams.set(
    'sslmode',
    'verify-full'
  );

  return url;
}
