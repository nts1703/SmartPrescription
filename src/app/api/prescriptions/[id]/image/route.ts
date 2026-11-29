import { requireUser } from '@/lib/backend/auth';
import { endpoint, ok } from '@/lib/backend/http';
export const runtime = 'nodejs';
import { idSchema } from '@/lib/backend/prescriptions';
import { getPrescriptionImage } from '@/lib/backend/ocr';
type Context={params:Promise<{id:string}>};
export async function GET(_r:Request,c:Context){return endpoint(async()=>getPrescriptionImage((await requireUser()).id,idSchema.parse((await c.params).id)));}
