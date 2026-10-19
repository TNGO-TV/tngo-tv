import { assertOdooTestCopyDb, odooTestCopy } from "../odoo-test-copy";
import { OdooModels } from "./schema";
import { academyCompanyVals } from "./company";
import { getAcademyOdooConfig } from "./config";

/**
 * Find or create a learner partner under the configured Academy company.
 * Always stamps company_id so Attendees / chatter never hit multi-company errors.
 */
export async function findOrCreatePartner(input: {
  email: string;
  name: string;
  clerkUserId?: string | null;
}): Promise<number> {
  await assertOdooTestCopyDb();
  const { companyId } = getAcademyOdooConfig();
  const email = input.email.trim().toLowerCase();
  const existing = await odooTestCopy<Array<{ id: number; company_id: false | [number, string] }>>(
    OdooModels.resPartner,
    "search_read",
    {
      domain: [["email", "=ilike", email]],
      fields: ["id", "company_id"],
      limit: 1,
    },
  );
  if (existing[0]) {
    const vals: Record<string, unknown> = {};
    if (input.clerkUserId) vals.comment = `clerk:${input.clerkUserId}`;
    // If partner has no company, stamp the Academy company so UI reads stay in-company.
    if (!existing[0].company_id) vals.company_id = companyId;
    if (Object.keys(vals).length) {
      await odooTestCopy(OdooModels.resPartner, "write", {
        ids: [existing[0].id],
        vals,
      }).catch(() => undefined);
    }
    return existing[0].id;
  }
  const ids = await odooTestCopy<number[]>(OdooModels.resPartner, "create", {
    vals_list: [
      academyCompanyVals({
        name: input.name || email,
        email,
        comment: input.clerkUserId ? `clerk:${input.clerkUserId}` : "",
        type: "contact",
      }),
    ],
  });
  return Array.isArray(ids) ? ids[0] : ids;
}

export async function enrolPartnerInChannel(partnerId: number, channelId: number): Promise<number> {
  await assertOdooTestCopyDb();
  const existing = await odooTestCopy<Array<{ id: number }>>(OdooModels.slideChannelPartner, "search_read", {
    domain: [["partner_id", "=", partnerId], ["channel_id", "=", channelId]],
    fields: ["id"],
    limit: 1,
  });
  if (existing[0]) return existing[0].id;
  const ids = await odooTestCopy<number[]>(OdooModels.slideChannelPartner, "create", {
    vals_list: [{ partner_id: partnerId, channel_id: channelId }],
  });
  return Array.isArray(ids) ? ids[0] : ids;
}

export async function markSlideCompleted(partnerId: number, slideId: number, channelId: number): Promise<void> {
  await assertOdooTestCopyDb();
  const existing = await odooTestCopy<Array<{ id: number }>>(OdooModels.slideSlidePartner, "search_read", {
    domain: [["partner_id", "=", partnerId], ["slide_id", "=", slideId]],
    fields: ["id"],
    limit: 1,
  });
  if (existing[0]) {
    await odooTestCopy(OdooModels.slideSlidePartner, "write", {
      ids: [existing[0].id],
      vals: { completed: true },
    });
    return;
  }
  await odooTestCopy(OdooModels.slideSlidePartner, "create", {
    vals_list: [{ partner_id: partnerId, slide_id: slideId, channel_id: channelId, completed: true }],
  });
}
