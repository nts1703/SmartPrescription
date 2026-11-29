import { requireUser } from '@/lib/backend/auth';
import { endpoint, ok } from '@/lib/backend/http';
export const runtime = 'nodejs';
import { listPrescriptions, createPrescription, createSchema, prescriptionJson } from '@/lib/backend/prescriptions';
export async function GET(r:Request){return endpoint(async()=>ok(await listPrescriptions((await requireUser()).id,new URL(r.url).searchParams)));}
export async function POST(r:Request){return endpoint(async()=>{const user=await requireUser();return ok(await createPrescription(user.id,createSchema.parse(await prescriptionJson(r))),201);});}
