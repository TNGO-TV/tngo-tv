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
    if (tag && tag.group_id?.[1] === (getAcademyOdooConfig().channelTagGroupName || "Channel") && channelTags[tag.name]) return { name: tag.name, slug: channelTags[tag.name] };
  }
  return { name: "", slug: "" };
}

export function mapCourse(
  channel: OdooSlideChannelRow,
  tags: OdooTagRow[],
  priceMinor: number | null,
  currency: string | null = null,
): PublishedAcademyCourse {
  const channelMeta = channelSlugFromTags(channel.tag_ids || [], tags);
  const paid = channel.enroll === "payment";
  return {
    id: courseId(channel.id),
    slug: courseSlug(channel),
    title: channel.name,
    shortDescription: stripHtml(channel.description_short) || stripHtml(channel.description) || "",
    description: stripHtml(channel.description_html) || stripHtml(channel.description) || "",
    level: tags.find((tag) => channel.tag_ids?.includes(tag.id) && tag.group_id?.[1] === "Level")?.name ?? "",
    accessModel: paid ? "paid" : "free",
    priceMinor: paid ? priceMinor : 0,
    currency: paid ? currency : null,
    estimatedDurationMinutes: channel.total_time > 0 ? Math.ceil(channel.total_time * 60) : null,
    lessonCount: Number(channel.total_slides) || 0,
    instructorName: channel.user_id ? channel.user_id[1] : null,
    academyChannelName: channelMeta.name,
    academyChannelSlug: channelMeta.slug,
    coverUrl: channel.image_1920 ? `/api/academy/covers/odoo/odoo_${channel.id}` : null,
    testCheckoutAvailable: paid && env.STRIPE_TEST_CHECKOUT_ENABLED?.trim().toLowerCase() === "true",
  };
}

export function mapModules(slides: OdooSlideSlideRow[]) {
  const ordered = [...slides].sort((a, b) => a.sequence - b.sequence || a.id - b.id);
  const sections = ordered.filter((slide) => slide.is_category);
  const lessons = ordered.filter((slide) => !slide.is_category);
  const grouped = new Map<number, OdooSlideSlideRow[]>();
  for (const lesson of lessons) {
    const section = lesson.category_id
      ? sections.find((item) => item.id === (lesson.category_id as [number, string])[0])
      : sections.filter((item) => item.sequence < lesson.sequence).at(-1);
    const key = section?.id ?? 0;
    grouped.set(key, [...(grouped.get(key) ?? []), lesson]);
  }
  const bases = [...(grouped.has(0) ? [{ id: 0, name: "Lessons" }] : []), ...sections];
  return bases.map((section, index) => ({
    id: `odoo_section_${section.id}`,
    title: section.name,
    summary: "",
    position: index + 1,
    lessons: (grouped.get(section.id) ?? []).map((lesson, lessonIndex) => ({
      id: `odoo_slide_${lesson.id}`,
      slug: `lesson-${lesson.id}`,
      title: lesson.name,
      description: "",
      lessonType: lesson.slide_type === "slides" ? "slides" : lesson.slide_category || "video",
      durationMs: lesson.completion_time > 0 ? Math.round(Number(lesson.completion_time) * 3_600_000) : null,
      previewAvailable: lesson.is_preview === true,
      requiresSignIn: lesson.tagNames?.includes("sign-in-required") === true,
      isIntro: lesson.sequence === 0 && lesson.slide_category === "video" && lesson.is_preview === true &&
        lesson.tagNames?.some((tag) => tag.toLowerCase() === "intro") === true &&
        lesson.completion_time > 0 && lesson.completion_time <= 2 / 60,
      position: lessonIndex + 1,
      muxPlaybackId: lesson.x_mux_playback_id || null,
      muxAssetId: lesson.x_mux_asset_id || null,
    })),
  }));
}
