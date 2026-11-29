import { requireUser } from '@/lib/backend/auth';
import { endpoint, ok } from '@/lib/backend/http';
export const runtime = 'nodejs';
import { idSchema, getPrescription, patchPrescription, patchSchema, prescriptionJson } from '@/lib/backend/prescriptions';
type Context={params:Promise<{id:string}>};
export async function GET(_r:Request,c:Context){return endpoint(async()=>ok(await getPrescription((await requireUser()).id,idSchema.parse((await c.params).id))));}
export async function PATCH(r:Request,c:Context){return endpoint(async()=>{const user=await requireUser();return ok(await patchPrescription(user.id,idSchema.parse((await c.params).id),patchSchema.parse(await prescriptionJson(r))));});}
