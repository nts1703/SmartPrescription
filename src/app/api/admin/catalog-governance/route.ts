import {

  endpoint,

  ok

} from '@/lib/backend/http';

import {

  catalogReadiness,

  mutateCatalog

} from '@/lib/backend/catalog-governance';

export const runtime='nodejs';

export async function GET(r:Request){

  return endpoint(async()=>{

    const id=
      new URL(r.url)
        .searchParams
        .get('versionId');

    return ok(
      await catalogReadiness(id)
    );
  });
}

export async function POST(r:Request){

  return endpoint(async()=>

    ok(await mutateCatalog(r))
  );
}
