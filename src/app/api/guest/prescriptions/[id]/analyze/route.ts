import { endpoint,ok } from '@/lib/backend/http';

import {
  requireGuest
} from '@/lib/backend/guest-management';

import {
  requireMutationOrigin
} from '@/lib/backend/identity-policy';

import {
  idSchema,
  prescriptionJson
} from '@/lib/backend/prescriptions';

import {
  analyze,
  analyzeSchema,
  latestAnalysis
} from '@/lib/backend/analysis-v3';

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

    const input=analyzeSchema.parse(
      await prescriptionJson(request)
    );

    return ok(
      await analyze(
        guest,
        id,
        input
      ),
      201
    );
  });
}

export async function GET(
  request:Request,
  context:Context
){

  return endpoint(async()=>{

    const guest=await requireGuest(request);

    const id=idSchema.parse(
      (await context.params).id
    );

    return ok(
      await latestAnalysis(guest,id)
    );
  });
}
