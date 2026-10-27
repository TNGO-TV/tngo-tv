import {odooEnabled,odooDisabledResponse} from '../../../../../lib/server/odoo-enabled';
import { env } from "cloudflare:workers";
import { getD1 } from "../../../../../db";
import { CommerceError } from "../../../../../lib/domain/commerce-policy";
import { validOdooBridgeAuthorization } from "../../../../../lib/server/odoo-bridge-auth";
import { OdooBridgeBodyError, readOdooBridgeJson } from "../../../../../lib/server/odoo-bridge-body";
import { createCreatorSettlementBridgeService } from "../../../../../lib/server/creator-settlement-bridge";

const headers = { "cache-control": "private, no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" };
const reply = (value: unknown, status = 200) => Response.json(value, { status, headers });
const failure = (code: string, status: number) => reply({ error: { code, message: "Creator settlement synchronization could not be completed." } }, status);

/** Dedicated VPS commerce capability. Existing catalog/CRM credentials and browser sessions cannot authorize it. */
export async function POST(request: Request) {
 if(!odooEnabled())return odooDisabledResponse();
  const token = env.TNGO_ODOO_COMMERCE_TOKEN;
  if (!/^[a-f0-9]{64}$/.test(token ?? "") || token === env.TNGO_ODOO_CRM_TOKEN || token === env.TNGO_ODOO_CATALOG_TOKEN) {
    return failure("CREATOR_SETTLEMENT_BRIDGE_UNAVAILABLE", 503);
  }
  if (!validOdooBridgeAuthorization(request, token)) return failure("UNAUTHORIZED", 401);
  if (request.headers.has("origin") || request.headers.has("content-encoding") || new URL(request.url).search) {
    return failure("INVALID_BRIDGE_REQUEST", 400);
  }
  try {
    const input = await readOdooBridgeJson(request, 32768);
    const db = getD1().withSession("first-primary");
    return reply(await createCreatorSettlementBridgeService({ db }).handle(input));
  } catch (error) {
    if (error instanceof OdooBridgeBodyError) return failure(error.code, error.code === "PAYLOAD_TOO_LARGE" ? 413 : 400);
    if (error instanceof CommerceError) return failure(error.code, error.status);
    return failure("CREATOR_SETTLEMENT_BRIDGE_UNAVAILABLE", 503);
  }
}
