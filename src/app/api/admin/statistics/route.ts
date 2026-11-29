import { requireAdmin } from '@/lib/backend/auth';
import { db } from '@/lib/backend/db';
import { endpoint, ok } from '@/lib/backend/http';
export const runtime = 'nodejs';
export async function GET() { return endpoint(async () => { await requireAdmin(); const p = db(); const [users, drugs, ingredients, interactions, prescriptions, verifiedLinks] = await Promise.all([p.user.count(), p.drug.count(), p.activeIngredient.count(), p.drugInteraction.count(), p.prescription.count(), p.drugIngredient.count({ where: { mappingStatus: 'VERIFIED' } })]); return ok({ users, drugs, ingredients, interactions, prescriptions, verifiedLinks }); }); }
