import {requireUser} from '@/lib/backend/auth';

import {
  endpoint,
  ok
} from '@/lib/backend/http';

import {
  listHistory
} from '@/lib/backend/history-management';

export const runtime='nodejs';

export async function GET(request:Request){

  return endpoint(async()=>{

    const user=await requireUser();

    return ok(

      await listHistory(

        user.id,

        new URL(request.url).searchParams
      )
    );
  });
}
