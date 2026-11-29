import { searchDrugs } from '@/lib/backend/catalog';
import { endpoint, ok } from '@/lib/backend/http';
export const runtime = 'nodejs';
export async function GET(request: Request) { return endpoint(async () => ok(await searchDrugs(new URL(request.url).searchParams))); }
