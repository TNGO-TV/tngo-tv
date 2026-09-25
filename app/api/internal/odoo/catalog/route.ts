import { env } from 'cloudflare:workers';
import { validOdooBridgeAuthorization } from '../../../../../lib/server/odoo-bridge-auth';
import { readOdooBridgeJson } from '../../../../../lib/server/odoo-bridge-body';
import { ODOO_CATALOG_MAX_BYTES, OdooCatalogError } from '../../../../../lib/server/odoo-catalog-schema.js';
import { storeOdooCatalogSnapshot } from '../../../../../lib/server/odoo-catalog-store';

const reply = (body: object, status: number) => Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } });

export async function POST(request: Request) {
  if (!/^[a-f0-9]{64}$/.test(env.TNGO_ODOO_CATALOG_TOKEN ?? '')) return reply({ ok: false, code: 'NOT_CONFIGURED' }, 503);
  if (!validOdooBridgeAuthorization(request, env.TNGO_ODOO_CATALOG_TOKEN)) return reply({ ok: false, code: 'UNAUTHORIZED' }, 401);
  if (new URL(request.url).search || !/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '') || request.headers.has('content-encoding')) {
    return reply({ ok: false, code: 'INVALID_REQUEST' }, 400);
  }
  try {
    const input = await readOdooBridgeJson(request, ODOO_CATALOG_MAX_BYTES);
    if (!env.BUCKET) return reply({ ok: false, code: 'STORAGE_UNAVAILABLE' }, 503);
    const result = await storeOdooCatalogSnapshot(env.BUCKET, input);
    return reply(result, result.ok ? 200 : 409);
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
    if (code === 'PAYLOAD_TOO_LARGE') return reply({ ok: false, code }, 413);
    if (code === 'INVALID_JSON') return reply({ ok: false, code }, 400);
    if (error instanceof OdooCatalogError && code === 'INVALID_SNAPSHOT') return reply({ ok: false, code }, 400);
    return reply({ ok: false, code: 'STORAGE_UNAVAILABLE' }, 503);
  }
}
