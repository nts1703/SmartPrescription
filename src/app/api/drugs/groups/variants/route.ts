import { listDrugGroupVariants } from '@/lib/backend/catalog';
import { endpoint, ok } from '@/lib/backend/http';

export const runtime = 'nodejs';

export async function GET(request:Request) {
  return endpoint(async()=>ok(await listDrugGroupVariants(new URL(request.url).searchParams)));
}
