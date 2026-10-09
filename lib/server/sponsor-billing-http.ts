import { getD1 } from "../../db";
import { CommerceError } from "../domain/commerce-policy";
import { getCustomerContext } from "./customer-context";
import { requireSameOrigin } from "./request";
import { readOdooBridgeJson, OdooBridgeBodyError } from "./odoo-bridge-body";
import { testSiteSponsorBilling, workerSettings } from "./test-site-billing";
const headers = { "cache-control": "private, no-store", "referrer-policy": "no-referrer" };
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });
const failure = (error: unknown) => reply({ code: error instanceof CommerceError || error instanceof OdooBridgeBodyError ? error.code : "SPONSOR_BILLING_UNAVAILABLE" },
  error instanceof CommerceError ? error.status : error instanceof OdooBridgeBodyError ? 400 : 503);

/** Owner (studio) and sponsor (account) handlers. Only the isolated test site is configured. */
export function createSponsorBillingHttp(role: "owner" | "sponsor") {
  async function context(request: Request) {
    const user = getCustomerContext()?.user;
    if (!user) throw new CommerceError("ACCOUNT_REQUIRED", 401);
    if (new URL(request.url).search) throw new CommerceError("INVALID_QUERY", 400);
    const billing = testSiteSponsorBilling(workerSettings(), new URL(request.url).origin, getD1().withSession("first-primary"));
    if (!billing) throw new CommerceError("SPONSOR_BILLING_NOT_CONFIGURED", 404);
    return { user, billing };
  }
  async function GET(request: Request) {
    try { const { user, billing } = await context(request); return reply(role === "owner" ? await billing.ownerList(user) : await billing.sponsorList(user)); }
    catch (error) { return failure(error); }
  }
  async function POST(request: Request) {
    const denied = requireSameOrigin(request); if (denied) return denied;
    try {
      const { user, billing } = await context(request);
      if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) throw new CommerceError("JSON_REQUIRED", 400);
      const input = await readOdooBridgeJson(request, 4096) as Record<string, unknown>;
      if (!input || typeof input !== "object" || Array.isArray(input)) throw new CommerceError("SPONSOR_BILL_INVALID", 400);
      const { action, ...rest } = input;
      if (role === "owner" && action === "create") return reply(await billing.create(user, rest));
      if (role === "owner" && action === "refresh") return reply(await billing.refresh(user, String(rest.id), true));
      if (role === "sponsor" && action === "pay") return reply(await billing.pay(user, String(rest.id)));
      if (role === "sponsor" && action === "refresh") return reply(await billing.refresh(user, String(rest.id)));
      if (role === "sponsor" && (action === "invoice" || action === "credit")) {
        const document = await billing.invoice(user, String(rest.id), action);
        return new Response(document.bytes, { headers: { ...headers, "content-type": "application/pdf", "content-length": String(document.bytes.byteLength),
          "content-disposition": `attachment; filename="${document.filename}"`, "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox" } });
      }
      throw new CommerceError("SPONSOR_BILL_INVALID", 400);
    } catch (error) { return failure(error); }
  }
  return { GET, POST };
}
