import { env } from "cloudflare:workers";
import { publicElearningRecord, type PublicElearningRecord } from "../domain/academy-elearning-record";
import { getPublishedAcademyCourse, listPublishedAcademyCourses } from "./academy-public";
import { reconcileAcademyOdooLinks } from "./academy-odoo-links";
import { createAcademyAdapter } from "./odoo-academy-adapter/index.js";
import { readOdooCatalogSnapshot } from "./odoo-catalog-store";

async function publishedAdapter() {
  return createAcademyAdapter({
    nativeCourses: { listPublishedAcademyCourses, getPublishedAcademyCourse },
    catalogStore: {
      read: async () => {
        const snapshot = await readOdooCatalogSnapshot(env.BUCKET);
        const reconciled = await reconcileAcademyOdooLinks(snapshot?.envelope.state ?? null);
        return reconciled.state;
      },
    },
  });
}

/** Published Academy courses whose public Odoo eLearning title matches. */
export async function listPublishedElearningCourses(): Promise<PublicElearningRecord[]> {
  try {
    const rows = await (await publishedAdapter()).listPublishedCourses();
    return rows.flatMap((row) => {
      const record = publicElearningRecord(row.course, row);
      return record ? [record] : [];
    });
  } catch {
    return [];
  }
}

/** One published course, or null when the eLearning record cannot be shown. */
export async function readPublishedElearningCourse(slug: string): Promise<PublicElearningRecord | null> {
  try {
    const row = await (await publishedAdapter()).getPublishedCourse({ value: slug, lookup: "slug" });
    return row ? publicElearningRecord(row.course, row) : null;
  } catch {
    return null;
  }
}
