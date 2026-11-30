import { endpoint, ok } from '@/lib/backend/http';

import {
  requireGuest
} from '@/lib/backend/guest-management';

import {
  requireMutationOrigin
} from '@/lib/backend/identity-policy';

import {
  idSchema
} from '@/lib/backend/prescriptions';

import {
  runPrescriptionOcr
} from '@/lib/backend/ocr';

export const runtime='nodejs';

type Context={
  params:Promise<{id:string}>
};

export async function POST(
  request:Request,
  context:Context
){

  return endpoint(async()=>{

    requireMutationOrigin(request);

    const guest=await requireGuest(request);

    const id=idSchema.parse(
      (await context.params).id
    );

    return ok(
      await runPrescriptionOcr(
        request,
        guest,
        id
      )
    );
  });
}
