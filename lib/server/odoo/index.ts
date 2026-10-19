/**
 * Academy Odoo service layer.
 * Transport: lib/server/odoo-test-copy.ts (JSON-2 Bearer, pinned test copy).
 * Schema/config: ./schema.ts, ./config.ts
 * Domain services: catalogue, partners, crm, sales
 */
export { getAcademyOdooConfig, academyOdooTarget, academyOdooAllowLive, assertNotLiveHost } from "./config";
export type { AcademyOdooConfig, AcademyOdooTarget } from "./config";
export { OdooModels, OdooFields, AcademyCustomFields } from "./schema";
export type {
  OdooModelName,
  OdooSlideChannelRow,
  OdooSlideSlideRow,
  OdooTagRow,
  OdooPartnerRow,
} from "./schema";
export { cacheGet, cacheSet, cacheInvalidate, cacheRemember } from "./cache";
export {
  stripHtml,
  parseOdooCourseId,
  courseId,
  courseSlug,
  channelSlugFromTags,
  mapCourse,
  mapModules,
} from "./mappers";
export { academyCompanyVals, academyCompanyContext } from "./company";
export {
  listOdooPublishedCourses,
  getOdooPublishedCourse,
  getOdooPublishedCourseWithMux,
  invalidateCatalogueCache,
  resolveChannelTagId,
} from "./catalogue";
export { findOrCreatePartner, enrolPartnerInChannel, markSlideCompleted } from "./partners";
export {
  createInstructorCrmLead,
  createAcademyEnquiryLead,
  expectedStagesForTeam,
  findInstructorLeadByEmail,
  findInstructorLeadById,
  updateInstructorCrmOnboarding,
} from "./crm";
export type { InstructorLeadSummary } from "./crm";
export { startOdooPaidCheckout, completeOdooPaidCheckout } from "./sales";

export {
  odooTestCopy,
  odooTestCopyConfigured,
  assertOdooTestCopyDb,
  OdooTestCopyError,
  ODOO_TEST_ORIGIN,
  ODOO_TEST_HOST,
  ODOO_TEST_DB,
  ODOO_TEST_UUID,
} from "../odoo-test-copy";
