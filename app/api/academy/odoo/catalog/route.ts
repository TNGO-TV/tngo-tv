import { listOdooPublishedCourses, odooTestCopyConfigured } from "../../../../../lib/server/academy-odoo";
import { OdooTestCopyError } from "../../../../../lib/server/odoo-test-copy";

/** Temporary diagnostic for local proof — lists published Academy courses from the test copy. */
export async function GET() {
  if (!odooTestCopyConfigured()) {
    return Response.json({ configured: false, courses: [] }, { status: 503 });
  }
  try {
    const courses = await listOdooPublishedCourses();
    return Response.json({
      configured: true,
      count: courses.length,
      courses: courses.map((c) => ({
        id: c.id,
        slug: c.slug,
        title: c.title,
        channel: c.academyChannelSlug,
        accessModel: c.accessModel,
        priceMinor: c.priceMinor,
      })),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "error";
    const code = error instanceof OdooTestCopyError ? error.code : "UNKNOWN";
    return Response.json({ configured: true, error: code, message }, { status: 503 });
  }
}
