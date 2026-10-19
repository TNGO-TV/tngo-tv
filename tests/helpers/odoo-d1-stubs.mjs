/**
 * Stubs for Academy Odoo helpers when integration tests exercise the D1 path.
 * The enroll/checkout/public loaders strip imports; without these, parseOdooCourseId
 * and odooTestCopyConfigured throw ReferenceError at runtime.
 */
export const odooD1Stubs = {
  odooTestCopyConfigured: () => false,
  parseOdooCourseId: () => null,
  listOdooPublishedCourses: async () => [],
  getOdooPublishedCourse: async () => null,
  getOdooPublishedCourseWithMux: async () => null,
  findOrCreatePartner: async () => {
    throw new Error("Odoo stub: unexpected partner create in D1 fixture");
  },
  enrolPartnerInChannel: async () => {
    throw new Error("Odoo stub: unexpected enrol in D1 fixture");
  },
  startOdooPaidCheckout: async () => {
    throw new Error("Odoo stub: unexpected paid checkout in D1 fixture");
  },
  completeOdooPaidCheckout: async () => {
    throw new Error("Odoo stub: unexpected checkout complete in D1 fixture");
  },
  OdooTestCopyError: class OdooTestCopyError extends Error {
    constructor(code, message, status = 503) {
      super(message);
      this.code = code;
      this.status = status;
      this.name = "OdooTestCopyError";
    }
  },
};
