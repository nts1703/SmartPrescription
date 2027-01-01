import { requireUser } from '@/lib/backend/auth';
import { endpoint, ok, readJson } from '@/lib/backend/http';
import { addProfileMedication, addProfileMedicationSchema, idSchema } from '@/lib/backend/prescriptions';

export const runtime='nodejs';
type Context={params:Promise<{id:string}>};

export async function POST(request:Request,context:Context){
  return endpoint(async()=>{
    const user=await requireUser();
    const profileId=idSchema.parse((await context.params).id);
    const input=addProfileMedicationSchema.parse(await readJson(request));
    return ok(await addProfileMedication(user.id,profileId,input),201);
  });
}
