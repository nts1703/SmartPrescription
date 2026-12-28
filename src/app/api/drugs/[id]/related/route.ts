import { relatedDrugs } from '@/lib/backend/catalog';
import { endpoint, ok } from '@/lib/backend/http';
export const runtime = 'nodejs';
export async function GET() { return endpoint(async () => ok(await relatedDrugs())); }
