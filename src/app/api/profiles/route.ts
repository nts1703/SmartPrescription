import { requireUser } from '@/lib/backend/auth';
import { endpoint, ok } from '@/lib/backend/http';
export const runtime = 'nodejs';
import { createProfile, profileSchema, prescriptionJson } from '@/lib/backend/prescriptions';
import { listProfiles } from '@/lib/backend/profile-management';
export async function GET(){return endpoint(async()=>ok(await listProfiles((await requireUser()).id)));}
export async function POST(r:Request){return endpoint(async()=>{const user=await requireUser();return ok(await createProfile(user.id,profileSchema.parse(await prescriptionJson(r))),201);});}
