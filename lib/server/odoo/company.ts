import { getAcademyOdooConfig } from "./config";

/** Always stamp Academy creates with the configured company (default TNGo Media). */
export function academyCompanyVals(extra: Record<string, unknown> = {}): Record<string, unknown> {
  const { companyId } = getAcademyOdooConfig();
  return { company_id: companyId, ...extra };
}

export function academyCompanyContext(extra: Record<string, unknown> = {}): Record<string, unknown> {
  const { companyId, websiteId } = getAcademyOdooConfig();
  return {
    allowed_company_ids: [companyId],
    website_id: websiteId,
    ...extra,
  };
}
