import { env } from "cloudflare:workers";
import { invalidateCatalogueCache } from "../../../../../lib/server/odoo";

export const runtime = "edge";

/**
 * Token-guarded cache invalidation for Academy Odoo catalogue.
 * Odoo Studio / automation can POST here after publishing a course or changing tags.
 * Header: Authorization: Bearer <ACADEMY_ODOO_WEBHOOK_TOKEN>
 */
export async function POST(request: Request) {
  const expected = env.ACADEMY_ODOO_WEBHOOK_TOKEN?.trim() ?? "";
  if (!expected) {
    return Response.json({ error: "invalidation_unavailable" }, { status: 503 });
  }
  const auth = request.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token || token !== expected) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  let prefix = "odoo:";
  try {
    const body = (await request.json()) as { prefix?: string };
    if (typeof body?.prefix === "string" && body.prefix.startsWith("odoo:")) prefix = body.prefix;
  } catch {
    /* empty body ok */
  }
  const cleared = invalidateCatalogueCache();
  return Response.json({ ok: true, cleared, prefix });
}
