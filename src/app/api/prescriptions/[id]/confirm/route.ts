import { requireUser } from '@/lib/backend/auth';
import { endpoint, ok } from '@/lib/backend/http';
export const runtime = 'nodejs';
import { idSchema, confirmSchema, confirmPrescription, prescriptionJson } from '@/lib/backend/prescriptions';
type Context={params:Promise<{id:string}>};
export async function POST(r:Request,c:Context){return endpoint(async()=>{const user=await requireUser();return ok(await confirmPrescription(user.id,idSchema.parse((await c.params).id),confirmSchema.parse(await prescriptionJson(r))));});}
