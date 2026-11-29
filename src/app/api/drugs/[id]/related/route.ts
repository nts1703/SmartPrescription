import { relatedDrugs } from '@/lib/backend/catalog';
import { endpoint, ok } from '@/lib/backend/http';
export const runtime = 'nodejs';
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) { return endpoint(async () => ok(await relatedDrugs((await context.params).id))); }
