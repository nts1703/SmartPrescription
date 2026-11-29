import { updateFeedback } from '@/lib/backend/admin-v4';
import { endpoint,ok } from '@/lib/backend/http';
export const runtime='nodejs';
export async function PATCH(r:Request,c:{params:Promise<{id:string}>}){return endpoint(async()=>ok(await updateFeedback((await c.params).id,r)));}
