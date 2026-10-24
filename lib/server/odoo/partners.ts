import { assertOdooTestCopyDb, odooTestCopy, OdooTestCopyError } from "../odoo-test-copy";
import { OdooModels } from "./schema";
import { academyCompanyVals } from "./company";
import { getAcademyOdooConfig } from "./config";

/**
 * Find or create a learner partner under the configured Academy company.
 * New contacts use the Academy company; existing shared contacts stay unchanged.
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
      domain: [["email", "=ilike", email], "|", ["company_id", "=", false], ["company_id", "=", companyId]],
      fields: ["id", "company_id"],
      limit: 2,
    },
  );
  if (existing.length > 1) throw new OdooTestCopyError("ACADEMY_PARTNER_AMBIGUOUS", "Account verification required.", 409);
  if (existing[0]) return existing[0].id;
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
