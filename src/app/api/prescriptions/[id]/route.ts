import { requireUser } from '@/lib/backend/auth';
import { endpoint, ok } from '@/lib/backend/http';
export const runtime = 'nodejs';
import { idSchema, getPrescription, patchPrescription, patchSchema, prescriptionJson } from '@/lib/backend/prescriptions';
type Context={params:Promise<{id:string}>};
export async function GET(_r:Request,c:Context){return endpoint(async()=>ok(await getPrescription((await requireUser()).id,idSchema.parse((await c.params).id))));}
export async function PATCH(r:Request,c:Context){return endpoint(async()=>{const user=await requireUser();return ok(await patchPrescription(user.id,idSchema.parse((await c.params).id),patchSchema.parse(await prescriptionJson(r))));});}


import {z} from 'zod';

import {
  requireMutationOrigin
} from '@/lib/backend/identity-policy';

import {
  revisionSchema
} from '@/lib/backend/prescriptions';

import {
  deletePrescriptionHistory
} from '@/lib/backend/history-management';

const deleteSchema=z.object({

  revision:revisionSchema,

  confirm:z.literal(true)

}).strict();

export async function DELETE(

  request:Request,

  context:Context
){

  return endpoint(async()=>{

    const user=await requireUser();

    requireMutationOrigin(request);

    const id=idSchema.parse(
      (await context.params).id
    );

    const input=deleteSchema.parse(

      await prescriptionJson(request)
    );

    return ok(

      await deletePrescriptionHistory(

        user.id,

        id,

        input.revision
      )
    );
  });
}
