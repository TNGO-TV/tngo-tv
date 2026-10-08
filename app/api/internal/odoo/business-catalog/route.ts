import { env } from "cloudflare:workers";
import { validOdooBridgeAuthorization } from "../../../../../lib/server/odoo-bridge-auth";
import { readOdooBridgeJson } from "../../../../../lib/server/odoo-bridge-body";
import { ODOO_BUSINESS_CATALOG_MAX_BYTES, OdooBusinessCatalogError, storeOdooBusinessCatalogSnapshot } from "../../../../../lib/server/odoo-business-catalog";

const reply = (body: object, status: number) => Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
export async function POST(request: Request) {
  if (!/^[a-f0-9]{64}$/.test(env.TNGO_ODOO_CATALOG_TOKEN ?? "")) return reply({ code: "NOT_CONFIGURED" }, 503);
  if (!validOdooBridgeAuthorization(request, env.TNGO_ODOO_CATALOG_TOKEN)) return reply({ code: "UNAUTHORIZED" }, 401);
  if (request.headers.has("origin") || new URL(request.url).search || request.headers.has("content-encoding")
    || !/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) return reply({ code: "INVALID_REQUEST" }, 400);
  try {
    const input = await readOdooBridgeJson(request, ODOO_BUSINESS_CATALOG_MAX_BYTES);
    if (!env.BUCKET) return reply({ code: "STORAGE_UNAVAILABLE" }, 503);
    const result = await storeOdooBusinessCatalogSnapshot(env.BUCKET, input);
    return reply(result, result.ok ? 200 : 409);
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? error.code : null;
    if (code === "PAYLOAD_TOO_LARGE") return reply({ code }, 413);
    if (code === "INVALID_JSON" || error instanceof OdooBusinessCatalogError && code === "INVALID_SNAPSHOT") return reply({ code }, 400);
    return reply({ code: "STORAGE_UNAVAILABLE" }, 503);
  }
}
