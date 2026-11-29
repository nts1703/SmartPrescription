import { requireUser } from '@/lib/backend/auth';
import { endpoint, ok } from '@/lib/backend/http';
export const runtime = 'nodejs';
import { idSchema } from '@/lib/backend/prescriptions';
import { runPrescriptionOcr } from '@/lib/backend/ocr';
type Context={params:Promise<{id:string}>};
export async function POST(r:Request,c:Context){return endpoint(async()=>{const user=await requireUser();return ok(await runPrescriptionOcr(r,user.id,idSchema.parse((await c.params).id)));});}
