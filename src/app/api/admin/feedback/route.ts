import { adminList } from '@/lib/backend/admin-v4';
import { endpoint,ok } from '@/lib/backend/http';
export const runtime='nodejs';
export async function GET(r:Request){return endpoint(async()=>ok(await adminList('feedback',r)));}
