// Delivers routed TNGO enquiries from the app's outbox into Odoo CRM as leads.
// Each lead carries the enquiry's public reference (x_tngo_enquiry_ref) and source
// digest (x_tngo_enquiry_hash), so a retry finds the existing lead instead of making
// a second one. The app's own receipt (acknowledgeOdooEnquiry) marks it delivered.
import { acknowledgeOdooEnquiry, nextOdooEnquiries, readOdooEnquiry } from "./odoo-enquiry-delivery";
import type { TngoEnquiryRouting } from "./tngo-enquiry-routing";
import type { OdooClaim, ShopOdooCall } from "./merchandise-stripe-odoo";
type Database = Pick<D1Database, "prepare" | "batch">;
type Row = Record<string, unknown>;
const context = { allowed_company_ids: [1], company_id: 1, mail_create_nosubscribe: true, mail_create_nolog: true, tracking_disable: true };
const leadId = (value: unknown) => { const id = Array.isArray(value) ? value[0] : value; if (!Number.isSafeInteger(id) || Number(id) < 1) throw new Error("LEAD_INVALID"); return Number(id); };

export function createOdooEnquiryCrm(options: { db: Database; call: ShopOdooCall; routing: TngoEnquiryRouting; claim: OdooClaim }) {
  const { db, call, routing, claim } = options;
  const allowed = routing.routes.map(route => route.routeId);
  async function deliverOne(eventId: string, version: number) {
    const { enquiry, sourceSha256 } = await readOdooEnquiry(db, eventId, version, allowed);
    const route = routing.routes.find(item => item.routeId === enquiry.routing.routeId);
    if (!route) throw new Error("ROUTE_UNAVAILABLE");
    const id = await claim("enquiry:" + enquiry.id, async () => {
      const found = await call("crm.lead", "search_read", { domain: [["x_tngo_enquiry_ref", "=", enquiry.publicReference], ["active", "in", [true, false]]],
        fields: ["id", "x_tngo_enquiry_hash", "team_id"], limit: 2, context }) as Row[];
      if (found.length > 1) throw new Error("DUPLICATE_LEAD");
      if (found.length) {
        if (found[0].x_tngo_enquiry_hash !== sourceSha256) throw new Error("LEAD_MISMATCH");
        return leadId(found[0].id);
      }
      // The form takes a free-text country: a 2-letter code or a country name.
      const named = String(enquiry.country ?? "").trim();
      const country = named ? await call("res.country", "search_read", { domain: named.length === 2 ? [["code", "=", named.toUpperCase()]] : [["name", "=ilike", named]], fields: ["id"], limit: 1, context }) as Row[] : [];
      const created = await call("crm.lead", "create", { vals_list: [{
        name: `${enquiry.subject}`.slice(0, 200), type: "lead", company_id: 1, team_id: route.teamId, stage_id: route.stageId, user_id: false,
        contact_name: enquiry.senderName, email_from: enquiry.replyEmail, description: enquiry.message,
        country_id: country[0] ? leadId(country[0].id) : false,
        x_tngo_enquiry_ref: enquiry.publicReference, x_tngo_enquiry_hash: sourceSha256,
      }], context }) as unknown[];
      return leadId(created[0]);
    });
    return acknowledgeOdooEnquiry(db, { eventId, expectedVersion: version, sourceSha256, leadId: id }, allowed);
  }
  /** Drains up to one queue page; one failing enquiry never blocks the others. */
  async function deliverPending() {
    const { events } = await nextOdooEnquiries(db, allowed);
    const results: Array<{ eventId: string; ok: boolean; code?: string }> = [];
    for (const event of events) {
      try { await deliverOne(event.id, event.version); results.push({ eventId: event.id, ok: true }); }
      catch (error) { results.push({ eventId: event.id, ok: false, code: error && typeof error === "object" && "code" in error ? String(error.code) : error instanceof Error ? error.message.slice(0, 60) : "FAILED" }); }
    }
    return results;
  }
  return { deliverOne, deliverPending };
}
