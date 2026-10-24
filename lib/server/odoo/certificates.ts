import { odooTestCopy } from "../odoo-test-copy";
import { learnerPartner } from "./learning";
import { getAcademyOdooConfig } from "./config";
export async function learnerCertificates(email: string) {
  const partnerId = await learnerPartner(email);
  if (!partnerId) return [];
  const installed = await odooTestCopy<Array<{ id: number }>>("ir.module.module", "search_read", { domain: [["name", "=", "website_slides_survey"], ["state", "=", "installed"]], fields: ["id"], limit: 1 });
  if (!installed.length) return [];
  const certificates = await odooTestCopy<Array<{ id: number; survey_id: [number, string]; end_datetime: string; scoring_percentage: number }>>("survey.user_input", "search_read", {
    domain: [["partner_id", "=", partnerId], ["slide_partner_id.partner_id", "=", partnerId], ["scoring_success", "=", true], ["slide_partner_id.survey_scoring_success", "=", true]], fields: ["id", "survey_id", "end_datetime", "scoring_percentage"], order: "end_datetime desc", limit: 200,
  });
  return certificates.map((certificate) => ({ id: certificate.id, title: certificate.survey_id[1], issuedAt: certificate.end_datetime, score: certificate.scoring_percentage, downloadUrl: `${getAcademyOdooConfig().origin}/survey/${certificate.survey_id[0]}/get_certification` }));
}
