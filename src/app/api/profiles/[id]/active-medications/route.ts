import {requireUser} from '@/lib/backend/auth';

import {
  endpoint,
  ok
} from '@/lib/backend/http';

import {
  idSchema
} from '@/lib/backend/prescriptions';

import {
  listActiveMedications
} from '@/lib/backend/history-management';

export const runtime='nodejs';

type Context={

  params:Promise<{id:string}>
};

export async function GET(

  request:Request,

  context:Context
){

  return endpoint(async()=>{

    const user=await requireUser();

    const id=idSchema.parse(
      (await context.params).id
    );

    return ok(

      await listActiveMedications(
        user.id,id
      )
    );
  });
}
