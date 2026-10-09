// Delivers newsletter preferences from the app's outbox into Odoo Email Marketing:
// one mailing contact per subscriber on the TNGO newsletter list, opted in or out to
// match the app. Then the app's own receipt (acknowledgeOdooNewsletterPreference)
// marks the preference delivered. Odoo never sends anything from this flow.
import { acknowledgeOdooNewsletterPreference, nextOdooNewsletterPreferences, readOdooNewsletterPreference } from "./odoo-newsletter-delivery";
import type { OdooClaim, ShopOdooCall } from "./merchandise-stripe-odoo";
type Database = Pick<D1Database, "prepare" | "batch">;
type Row = Record<string, unknown>;
export const TNGO_NEWSLETTER_LIST = "TNGO newsletter";
const context = { allowed_company_ids: [1], company_id: 1, mail_create_nosubscribe: true, mail_create_nolog: true, tracking_disable: true };
const idOf = (value: unknown) => { const id = Array.isArray(value) ? value[0] : value; if (!Number.isSafeInteger(id) || Number(id) < 1) throw new Error("ID_INVALID"); return Number(id); };

export function createOdooNewsletterMailing(options: { db: Database; call: ShopOdooCall; claim: OdooClaim; listName?: string }) {
  const { db, call, claim } = options, listName = options.listName ?? TNGO_NEWSLETTER_LIST;
  const search = (model: string, domain: unknown[], fields: string[], limit = 2) => call(model, "search_read", { domain, fields, limit, context }) as Promise<Row[]>;
  const create = async (model: string, vals: Row) => idOf(((await call(model, "create", { vals_list: [vals], context })) as unknown[])[0]);
  let list: Promise<number> | null = null;
  const listId = () => list ??= claim("newsletter-list", async () => {
    const found = await search("mailing.list", [["name", "=", listName]], ["id"]);
    return found.length ? idOf(found[0].id) : create("mailing.list", { name: listName });
  }).catch(error => { list = null; throw error; });

  async function deliverOne(eventId: string, version: number) {
    const { preference, sourceSha256 } = await readOdooNewsletterPreference(db, eventId, version);
    const email = String(preference.email).trim().toLowerCase(), optOut = preference.status !== "subscribed";
    const ref = "tngo:newsletter:" + String(preference.externalId).slice(0, 80);
    const ids = await claim("newsletter:" + preference.id, async () => {
      const list = await listId();
      const partners = await search("res.partner", [["ref", "=", ref]], ["id"]);
      const partnerId = partners.length ? idOf(partners[0].id) : await create("res.partner", { name: email, email, ref, company_id: 1 });
      const contacts = await search("mailing.contact", [["email", "=", email]], ["id", "list_ids"]);
      const contactId = contacts.length ? idOf(contacts[0].id) : await create("mailing.contact", { name: email, email, list_ids: [[4, list]] });
      let subscription = await search("mailing.subscription", [["contact_id", "=", contactId], ["list_id", "=", list]], ["id", "opt_out"]);
      if (!subscription.length) { await create("mailing.subscription", { contact_id: contactId, list_id: list, opt_out: optOut }); subscription = await search("mailing.subscription", [["contact_id", "=", contactId], ["list_id", "=", list]], ["id", "opt_out"]); }
      if (subscription.length !== 1) throw new Error("SUBSCRIPTION_AMBIGUOUS");
      if (subscription[0].opt_out !== optOut) await call("mailing.subscription", "write", { ids: [idOf(subscription[0].id)], vals: { opt_out: optOut }, context });
      return { contactId: partnerId, mailingContactId: contactId };
    });
    return acknowledgeOdooNewsletterPreference(db, { eventId, expectedVersion: version, sourceSha256, ...ids });
  }
  async function deliverPending() {
    const { events } = await nextOdooNewsletterPreferences(db);
    const results: Array<{ eventId: string; ok: boolean; code?: string }> = [];
    for (const event of events) {
      try { await deliverOne(event.id, event.version); results.push({ eventId: event.id, ok: true }); }
      catch (error) { results.push({ eventId: event.id, ok: false, code: error && typeof error === "object" && "code" in error ? String(error.code) : error instanceof Error ? error.message.slice(0, 60) : "FAILED" }); }
    }
    return results;
  }
  return { deliverOne, deliverPending };
}
