import { assertOdooTestCopyDb, odooTestCopy, OdooTestCopyError } from "../odoo-test-copy";
import { OdooModels } from "./schema";
import { academyCompanyVals } from "./company";
import { getAcademyOdooConfig } from "./config";
import { cacheRemember } from "./cache";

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
}): Promise<{ leadId: number; teamId: number; backendUrl: string }> {
  await assertOdooTestCopyDb();
  const config = getAcademyOdooConfig();
  const teamId = await resolveTeamId(config.crm.instructorsTeamName);
  const firstStage = config.crm.instructorStages[0]?.name || "New Enquiry";
  const stageId = await resolveStageId(teamId, firstStage);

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
    backendUrl: `${config.origin}/odoo/crm.lead/${leadId}`,
  };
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

/** Expected stage names for a team — used by docs and contract checks. */
export function expectedStagesForTeam(team: "instructors" | "academy") {
  const config = getAcademyOdooConfig();
  return team === "instructors" ? config.crm.instructorStages : config.crm.academyStages;
}
