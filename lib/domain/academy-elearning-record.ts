export type PublicElearningRecord = {
  id: string;
  slug: string;
  title: string;
  source: "odoo-elearning" | "tngo-d1";
};

const courseSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Whether a published TNGO course is confirmed by the foundation catalogue.
 * Enrollment is ignored: joining and progress stay on TNGO. A different title,
 * a private course, or a stale catalogue returns nothing. This result is not
 * a public label.
 */
export function publicElearningRecord(
  course: { id: string; slug: string; title: string },
  envelope: {
    metadataStatus: string;
    odooMetadata: { source: string; visibility: string; title: string } | null;
  },
): PublicElearningRecord | null {
  const metadata = envelope.odooMetadata;
  if (envelope.metadataStatus !== "mapped" || !metadata) return null;
  if (metadata.source !== "odoo_native" || metadata.visibility !== "public") return null;
  const title = course.title.trim();
  if (!course.id || !courseSlug.test(course.slug) || !title || metadata.title.trim() !== title) return null;
  return { id: course.id, slug: course.slug, title, source: "odoo-elearning" };
}
