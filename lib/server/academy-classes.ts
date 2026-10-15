import { listPublishedElearningCourses } from "./academy-elearning";

/** A published TNGO class. The course, enrollment, and progress stay in TNGO. */
export type PublishedClass = { id: string; slug: string; title: string };

/**
 * The one course-record boundary behind Academy.
 * Creator is a channel, not a course, and must not call this.
 * To leave the foundation, replace `courseRecords` with a reader of TNGO's
 * own published courses. Academy keeps the course shape, enrollment, and progress.
 */
const courseRecords = {
  async listPublished(): Promise<PublishedClass[]> {
    const rows = await listPublishedElearningCourses();
    return rows.map(({ id, slug, title }) => ({ id, slug, title }));
  },
};

export async function listPublishedClasses(): Promise<PublishedClass[]> {
  try {
    return await courseRecords.listPublished();
  } catch {
    return [];
  }
}
