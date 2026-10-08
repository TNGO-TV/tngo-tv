import { requireStudioOwner } from '../../../../lib/server/studio';
import { getOdooCatalogDashboard } from '../../../../lib/server/odoo-catalog';

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  try {
    return Response.json(await getOdooCatalogDashboard(), { headers: { 'cache-control': 'private, no-store' } });
  } catch {
    return Response.json({ ok: false, code: 'CATALOG_UNAVAILABLE' }, { status: 503, headers: { 'cache-control': 'private, no-store' } });
  }
}
