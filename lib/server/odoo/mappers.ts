import { env } from "cloudflare:workers";
import type { PublishedAcademyCourse } from "../academy-public";
import type { OdooSlideChannelRow, OdooSlideSlideRow, OdooTagRow } from "./schema";
import { getAcademyOdooConfig } from "./config";

export function stripHtml(value: string | undefined | null): string {
  if (!value) return "";
  return value.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

export function parseOdooCourseId(id: string): number | null {
  const m = /^odoo_(\d+)$/.exec(id);
  return m ? Number(m[1]) : null;
}

export function courseId(channelId: number): string {
  return `odoo_${channelId}`;
}

export function courseSlug(channel: Pick<OdooSlideChannelRow, "id" | "website_url">): string {
  const fromUrl = channel.website_url?.split("/").filter(Boolean).pop();
  if (fromUrl) return fromUrl;
  return `course-${channel.id}`;
}

export function channelSlugFromTags(
  tagIds: number[],
  tags: OdooTagRow[],
  channelTags = getAcademyOdooConfig().channelTags,
): { name: string; slug: string } {
  for (const id of tagIds) {
    const tag = tags.find((t) => t.id === id);
    if (tag && channelTags[tag.name]) return { name: tag.name, slug: channelTags[tag.name] };
  }
  return { name: "Academy", slug: "academy" };
}

export function mapCourse(
  channel: OdooSlideChannelRow,
  tags: OdooTagRow[],
  priceMinor: number | null,
): PublishedAcademyCourse {
  const channelMeta = channelSlugFromTags(channel.tag_ids || [], tags);
  const paid = channel.enroll === "payment";
  return {
    id: courseId(channel.id),
    slug: courseSlug(channel),
    title: channel.name,
    shortDescription: stripHtml(channel.description_short) || stripHtml(channel.description) || "",
    description: stripHtml(channel.description_html) || stripHtml(channel.description) || "",
    level: "",
    accessModel: paid ? "paid" : "free",
    priceMinor: paid ? priceMinor : 0,
    currency: paid ? "USD" : null,
    estimatedDurationMinutes: channel.total_time > 0 ? Math.ceil(channel.total_time) : null,
    lessonCount: Number(channel.total_slides) || 0,
    instructorName: channel.user_id ? channel.user_id[1] : null,
    academyChannelName: channelMeta.name,
    academyChannelSlug: channelMeta.slug,
    coverUrl: null,
    testCheckoutAvailable: paid && Boolean(env.STRIPE_TEST_CHECKOUT_ENABLED),
  };
}

export function mapModules(slides: OdooSlideSlideRow[]) {
  const sections = slides.filter((s) => s.is_category);
  const lessons = slides.filter((s) => !s.is_category);
  const bases = sections.length
    ? sections
    : [{ id: 0, name: "Lessons", sequence: 0, is_category: true } as OdooSlideSlideRow];
  return bases.map((section, index) => {
    let assigned: OdooSlideSlideRow[];
    if (sections.length) {
      const seq = section.sequence ?? 0;
      const nextSeq = sections[index + 1]?.sequence ?? Number.POSITIVE_INFINITY;
      const byCategory = lessons.filter((l) => l.category_id && l.category_id[0] === section.id);
      assigned = byCategory.length
        ? byCategory
        : lessons.filter((l) => (l.sequence ?? 0) > seq && (l.sequence ?? 0) < nextSeq);
    } else {
      assigned = lessons;
    }
    return {
      id: `odoo_section_${section.id || index}`,
      title: section.name,
      summary: "",
      position: index + 1,
      lessons: assigned.map((lesson, lessonIndex) => ({
        id: `odoo_slide_${lesson.id}`,
        slug: `lesson-${lesson.id}`,
        title: lesson.name,
        description: "",
        lessonType: lesson.slide_category || "video",
        durationMs: lesson.completion_time ? Math.round(Number(lesson.completion_time) * 60 * 1000) : null,
        previewAvailable: false,
        position: lessonIndex + 1,
        muxPlaybackId: lesson.x_mux_playback_id || null,
        muxAssetId: lesson.x_mux_asset_id || null,
      })),
    };
  });
}
