import { assertOdooTestCopyDb, odooTestCopy, OdooTestCopyError } from "../odoo-test-copy";
import { OdooModels } from "./schema";
import { academyCompanyVals } from "./company";
import { getAcademyOdooConfig } from "./config";
import { cacheRemember } from "./cache";
import { findOrCreatePartner } from "./partners";

async function resolveTeamId(teamName: string): Promise<number> {
  return cacheRemember(`odoo:team:${teamName}`, async () => {
    const team = (
      await odooTestCopy<Array<{ id: number }>>(OdooModels.crmTeam, "search_read", {
        domain: [["name", "=", teamName]],
        fields: ["id"],
        limit: 1,
      })
    )[0];
    if (!team) throw new OdooTestCopyError("ODOO_CRM_TEAM_MISSING", `${teamName} team missing.`, 503);
    return team.id;
  });
}

async function resolveStageId(teamId: number, stageName: string): Promise<number | undefined> {
  const stage = (
    await odooTestCopy<Array<{ id: number }>>(OdooModels.crmStage, "search_read", {
      domain: [["name", "=", stageName], ["team_ids", "in", [teamId]]],
      fields: ["id"],
      limit: 1,
    })
  )[0];
  return stage?.id;
}

export async function createInstructorCrmLead(input: {
  name: string;
  email: string;
  phone: string;
  country: string;
  channels: string[];
  experience: string;
  credentials: string;
  sampleVideoUrl: string;
  socialLinks: string;
  certificationLinks: string[];
  certificationFileNames?: string[];
  clerkUserId?: string | null;
}): Promise<{ leadId: number; teamId: number; partnerId: number; backendUrl: string }> {
  await assertOdooTestCopyDb();
  const config = getAcademyOdooConfig();
  const teamId = await resolveTeamId(config.crm.instructorsTeamName);
  const firstStage = config.crm.instructorStages[0]?.name || "New Enquiry";
  const stageId = await resolveStageId(teamId, firstStage);

  const partnerId = await findOrCreatePartner({
    email: input.email,
    name: input.name,
    clerkUserId: input.clerkUserId,
  });

  const tagIds: number[] = [];
  for (const channel of input.channels) {
    let tag = (
      await odooTestCopy<Array<{ id: number }>>(OdooModels.crmTag, "search_read", {
        domain: [["name", "=", channel]],
        fields: ["id"],
        limit: 1,
      })
    )[0];
    if (!tag) {
      const ids = await odooTestCopy<number[]>(OdooModels.crmTag, "create", { vals_list: [{ name: channel }] });
      tag = { id: Array.isArray(ids) ? ids[0] : ids };
    }
    tagIds.push(tag.id);
  }

  const description = [
    `Channels: ${input.channels.join(", ")}`,
    `Country: ${input.country}`,
    "",
    "Experience:",
    input.experience,
    "",
    "Credentials:",
    input.credentials,
    "",
    `Sample video: ${input.sampleVideoUrl}`,
    `Social: ${input.socialLinks}`,
    input.certificationLinks.length ? `Certification links: ${input.certificationLinks.join(", ")}` : "",
    input.certificationFileNames?.length
      ? `Certification files named (not stored on TNGO site): ${input.certificationFileNames.join(", ")}`
      : "",
    "Agreed to instructor terms: yes",
  ]
    .filter(Boolean)
    .join("\n");

  const ids = await odooTestCopy<number[]>(OdooModels.crmLead, "create", {
    vals_list: [
      academyCompanyVals({
        name: `Teach on TNGO — ${input.name}`,
        contact_name: input.name,
        email_from: input.email,
        phone: input.phone,
        partner_id: partnerId,
        description,
        type: "opportunity",
        team_id: teamId,
        stage_id: stageId,
        tag_ids: [[6, 0, tagIds]],
      }),
    ],
  });
  const leadId = Array.isArray(ids) ? ids[0] : ids;
  return {
    leadId,
    teamId,
    partnerId,
    backendUrl: `${config.origin}/odoo/crm.lead/${leadId}`,
  };
}

export type InstructorLeadSummary = {
  leadId: number;
  name: string;
  email: string;
  stageName: string;
  teamId: number;
};

/** Latest Instructors-team lead for this email (no local DB). */
export async function findInstructorLeadByEmail(email: string): Promise<InstructorLeadSummary | null> {
  await assertOdooTestCopyDb();
  const config = getAcademyOdooConfig();
  const teamId = await resolveTeamId(config.crm.instructorsTeamName);
  const rows = await odooTestCopy<
    Array<{ id: number; name: string; email_from: string; stage_id: false | [number, string]; team_id: [number, string] }>
  >(OdooModels.crmLead, "search_read", {
    domain: [
      ["team_id", "=", teamId],
      ["email_from", "=ilike", email.trim().toLowerCase()],
    ],
    fields: ["id", "name", "email_from", "stage_id", "team_id"],
    limit: 1,
    order: "id desc",
  });
  const row = rows[0];
  if (!row) return null;
  return {
    leadId: row.id,
    name: row.name,
    email: row.email_from,
    stageName: row.stage_id ? row.stage_id[1] : "",
    teamId,
  };
}

export async function findInstructorLeadById(leadId: number): Promise<InstructorLeadSummary | null> {
  await assertOdooTestCopyDb();
  const config = getAcademyOdooConfig();
  const teamId = await resolveTeamId(config.crm.instructorsTeamName);
  const rows = await odooTestCopy<
    Array<{ id: number; name: string; email_from: string; stage_id: false | [number, string]; team_id: [number, string] }>
  >(OdooModels.crmLead, "search_read", {
    domain: [["id", "=", leadId], ["team_id", "=", teamId]],
    fields: ["id", "name", "email_from", "stage_id", "team_id"],
    limit: 1,
  });
  const row = rows[0];
  if (!row) return null;
  return {
    leadId: row.id,
    name: row.name,
    email: row.email_from,
    stageName: row.stage_id ? row.stage_id[1] : "",
    teamId,
  };
}

/** Append onboarding details and move to Instructor Fit Review. */
export async function updateInstructorCrmOnboarding(
  leadId: number,
  input: {
    displayName: string;
    bio: string;
    location: string;
    channel: string;
    courseTitle: string;
    courseOutline: string;
    modules: string[];
    payoutCountry: string;
    payoutAccountHolder: string;
    accountUserId: string;
  },
): Promise<{ leadId: number; stageName: string; payoutStatus: "test_pending" | "not_started" }> {
  await assertOdooTestCopyDb();
  const config = getAcademyOdooConfig();
  const teamId = await resolveTeamId(config.crm.instructorsTeamName);
  const existing = (
    await odooTestCopy<Array<{ id: number; description: string; team_id: [number, string] }>>(OdooModels.crmLead, "search_read", {
      domain: [["id", "=", leadId], ["team_id", "=", teamId]],
      fields: ["id", "description", "team_id"],
      limit: 1,
    })
  )[0];
  if (!existing) throw new OdooTestCopyError("ODOO_CRM_LEAD_MISSING", "Instructor application not found.", 404);

  const fitStageName = config.crm.instructorStages.find((s) => s.name === "Instructor Fit Review")?.name
    || config.crm.instructorStages[1]?.name
    || "Instructor Fit Review";
  const stageId = await resolveStageId(teamId, fitStageName);

  const payoutStatus = input.payoutCountry && input.payoutAccountHolder ? "test_pending" : "not_started";
  const block = [
    "",
    "--- Onboarding ---",
    `Display name: ${input.displayName}`,
    `Bio: ${input.bio}`,
    input.location ? `Location: ${input.location}` : "",
    `Channel: ${input.channel}`,
    `Course title: ${input.courseTitle}`,
    "Outline:",
    input.courseOutline,
    input.modules.length ? `Modules: ${input.modules.join("; ")}` : "",
    input.payoutCountry ? `Payout country: ${input.payoutCountry}` : "",
    input.payoutAccountHolder ? `Payout account holder: ${input.payoutAccountHolder}` : "",
    `Payout status (Stripe test stub): ${payoutStatus}`,
    `Account ref: ${input.accountUserId}`,
  ]
    .filter(Boolean)
    .join("\n");

  const vals: Record<string, unknown> = {
    description: `${existing.description || ""}${block}`.slice(0, 100_000),
  };
  if (stageId) vals.stage_id = stageId;

  await odooTestCopy(OdooModels.crmLead, "write", { ids: [leadId], vals });
  return { leadId, stageName: fitStageName, payoutStatus };
}

export async function createAcademyEnquiryLead(input: {
  name: string;
  email: string;
  courseTitle: string;
  message?: string;
}): Promise<number> {
  await assertOdooTestCopyDb();
  const config = getAcademyOdooConfig();
  const teamId = await resolveTeamId(config.crm.academyTeamName);
  const firstStage = config.crm.academyStages[0]?.name || "New";
  const stageId = await resolveStageId(teamId, firstStage);
  const ids = await odooTestCopy<number[]>(OdooModels.crmLead, "create", {
    vals_list: [
      academyCompanyVals({
        name: `Academy enquiry — ${input.courseTitle}`,
        contact_name: input.name,
        email_from: input.email,
        description: input.message || "",
        type: "opportunity",
        team_id: teamId,
        stage_id: stageId,
      }),
    ],
  });
  return Array.isArray(ids) ? ids[0] : ids;
}

export function expectedStagesForTeam(team: "instructors" | "academy") {
  const config = getAcademyOdooConfig();
  return team === "instructors" ? config.crm.instructorStages : config.crm.academyStages;
}
