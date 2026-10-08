import { env } from "cloudflare:workers";
import { getD1 } from "../../../../db";
import { requireStudioOwner } from "../../../../lib/server/studio";
import { actorUserId } from "../../../../lib/server/request";
import { OdooOperationsError } from "../../../../lib/domain/odoo-operations";
import { getOdooOperationsDashboard, prepareOdooOperation } from "../../../../lib/server/odoo-operations";
import { OdooBridgeBodyError, readOdooBridgeJson } from "../../../../lib/server/odoo-bridge-body";

const headers = { "cache-control": "private, no-store", "referrer-policy": "no-referrer" };
function failure(error: unknown) {
  if (error instanceof OdooOperationsError) return Response.json({ ok: false, code: error.code }, { status: error.status, headers });
  if (error instanceof OdooBridgeBodyError) return Response.json({ ok: false, code: error.code }, { status: error.code === "PAYLOAD_TOO_LARGE" ? 413 : 400, headers });
  return Response.json({ ok: false, code: "OPERATIONS_UNAVAILABLE" }, { status: 503, headers });
}
export async function GET(request: Request) {
  try {
    const auth = await requireStudioOwner(request);
    if (auth.response) return auth.response;
    if (auth.organizationId !== "org_tngo") throw new OdooOperationsError("STUDIO_OWNER_REQUIRED", 403);
    return Response.json(await getOdooOperationsDashboard(getD1().withSession("first-primary"), auth.actor, actorUserId(request),
      { bridgeConfigured: /^[a-f0-9]{64}$/.test(env.TNGO_ODOO_CRM_TOKEN ?? "") }), { headers });
  } catch (error) { return failure(error); }
}
export async function POST(request: Request) {
  try {
    const auth = await requireStudioOwner(request, { sameOrigin: true });
    if (auth.response) return auth.response;
    if (auth.organizationId !== "org_tngo") throw new OdooOperationsError("STUDIO_OWNER_REQUIRED", 403);
    const input = await readOdooBridgeJson(request, 2048);
    const result = await prepareOdooOperation(getD1().withSession("first-primary"), input, auth.actor, actorUserId(request));
    return Response.json(result, { status: result.replayed ? 200 : 201, headers });
  } catch (error) { return failure(error); }
}
