/**
 * Compatibility surface for Academy ↔ Odoo.
 * Implementation lives in lib/server/odoo/* — import from there for new code.
 */
export {
  listOdooPublishedCourses,
  getOdooPublishedCourse,
  getOdooPublishedCourseWithMux,
  parseOdooCourseId,
  findOrCreatePartner,
  enrolPartnerInChannel,
  markSlideCompleted,
  createInstructorCrmLead,
  createAcademyEnquiryLead,
  startOdooPaidCheckout,
  completeOdooPaidCheckout,
  odooTestCopy,
  odooTestCopyConfigured,
  OdooTestCopyError,
  invalidateCatalogueCache,
  getAcademyOdooConfig,
} from "./odoo";
