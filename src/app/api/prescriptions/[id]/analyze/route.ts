import { requireUser } from '@/lib/backend/auth';
import { endpoint,ok } from '@/lib/backend/http';
import { idSchema,prescriptionJson } from '@/lib/backend/prescriptions';
import { analyze,analyzeSchema,latestAnalysis } from '@/lib/backend/analysis-v3';
export const runtime='nodejs';
type Context={params:Promise<{id:string}>};
export async function POST(r:Request,c:Context){return endpoint(async()=>{const u=await requireUser();return ok(await analyze(u.id,idSchema.parse((await c.params).id),analyzeSchema.parse(await prescriptionJson(r))),201);});}
export async function GET(_r:Request,c:Context){return endpoint(async()=>{const u=await requireUser();return ok(await latestAnalysis(u.id,idSchema.parse((await c.params).id)));});}
