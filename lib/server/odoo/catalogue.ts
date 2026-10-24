import {
  assertOdooTestCopyDb,
  odooTestCopy,
  odooTestCopyConfigured,
} from "../odoo-test-copy";
import type { PublishedAcademyCourse, PublishedAcademyCourseDetail } from "../academy-public";
import { OdooFields, OdooModels, type OdooSlideChannelRow, type OdooSlideSlideRow, type OdooTagRow } from "./schema";
import { cacheRemember, cacheInvalidate } from "./cache";
import { courseId, courseSlug, mapCourse, mapModules, parseOdooCourseId, stripHtml } from "./mappers";
import { getAcademyOdooConfig } from "./config";

export { parseOdooCourseId, courseId, courseSlug };

// Keep test-copy fixtures out of every public catalogue and direct course route.
const isRealOdooCourse = (row: OdooSlideChannelRow) =>
  Boolean(row.name.trim()) && !/\b(test|demo|example|sample|fixture)\b/i.test(row.name);

async function loadTags(): Promise<OdooTagRow[]> {
  return cacheRemember("odoo:tags", () =>
    odooTestCopy<OdooTagRow[]>(OdooModels.slideChannelTag, "search_read", {
      domain: [],
      fields: [...OdooFields["slide.channel.tag"]],
      limit: 100,
    }),
  );
}

async function loadChannels(domain: unknown[] = [["is_published", "=", true]]): Promise<OdooSlideChannelRow[]> {
  const key = `odoo:channels:${JSON.stringify(domain)}`;
  return cacheRemember(key, () =>
    odooTestCopy<OdooSlideChannelRow[]>(OdooModels.slideChannel, "search_read", {
      domain: [...domain, ["visibility", "=", "public"], "|", ["website_id", "=", false], ["website_id", "=", getAcademyOdooConfig().websiteId]],
      fields: [...OdooFields["slide.channel"]],
      context: { bin_size: true, allowed_company_ids: [getAcademyOdooConfig().companyId], website_id: getAcademyOdooConfig().websiteId },
      limit: 60,
      order: "id asc",
    }),
  );
}

async function productPriceMinor(productId: number | null): Promise<number | null> {
  if (!productId) return null;
  const rows = await odooTestCopy<Array<{ list_price: number }>>(OdooModels.productProduct, "search_read", {
    domain: [["id", "=", productId]],
    fields: ["list_price"],
    limit: 1,
  });
  const price = rows[0]?.list_price;
  if (price == null) return null;
  return Math.round(Number(price) * 100);
}

async function productCurrency(productId: number | null): Promise<string | null> {
  if (!productId) return null;
  const product = (await odooTestCopy<Array<{ currency_id: false | [number, string] }>>("product.product", "search_read", { domain: [["id", "=", productId]], fields: ["currency_id"], limit: 1 }))[0];
  const code = product?.currency_id ? product.currency_id[1] : null;
  return code && /^[A-Z]{3}$/.test(code) ? code : null;
}

export function invalidateCatalogueCache(): number {
  return cacheInvalidate("odoo:");
}

export async function listOdooPublishedCourses(channelSlug?: string): Promise<PublishedAcademyCourse[]> {
  if (!odooTestCopyConfigured()) return [];
  await assertOdooTestCopyDb();
  const [channels, tags] = await Promise.all([loadChannels(), loadTags()]);
  const out: PublishedAcademyCourse[] = [];
  for (const channel of channels.filter(isRealOdooCourse)) {
    const mapped = mapCourse(
      channel,
      tags,
      channel.product_id ? await productPriceMinor(channel.product_id[0]) : null,
      await productCurrency(channel.product_id ? channel.product_id[0] : null),
    );
    if (channelSlug && mapped.academyChannelSlug !== channelSlug) continue;
    out.push(mapped);
  }
  return out;
}

export async function getOdooPublishedCourseWithMux(slugOrId: string, lookup: "slug" | "id" = "slug") {
  if (!odooTestCopyConfigured()) return null;
  await assertOdooTestCopyDb();
  const config = getAcademyOdooConfig();
  let channel: OdooSlideChannelRow | undefined;
  if (lookup === "id") {
    const id = parseOdooCourseId(slugOrId) ?? (/^\d+$/.test(slugOrId) ? Number(slugOrId) : null);
    if (id == null) return null;
    channel = (await loadChannels([["id", "=", id], ["is_published", "=", true]]))[0];
  } else {
    channel = (await loadChannels()).find((c) => courseSlug(c) === slugOrId || courseId(c.id) === slugOrId);
  }
  if (!channel || !isRealOdooCourse(channel)) return null;
  const tags = await loadTags();
  const base = mapCourse(channel, tags, channel.product_id ? await productPriceMinor(channel.product_id[0]) : null, await productCurrency(channel.product_id ? channel.product_id[0] : null));
  const slides = await odooTestCopy<OdooSlideSlideRow[]>(OdooModels.slideSlide, "search_read", {
    domain: [["channel_id", "=", channel.id], ["is_published", "=", true]],
    fields: [...OdooFields["slide.slide"]],
    limit: 200,
    order: "sequence asc, id asc",
  });
  const tagIds = [...new Set(slides.flatMap((slide) => slide.tag_ids ?? []))];
  const slideTags = tagIds.length ? await odooTestCopy<Array<{ id: number; name: string }>>("slide.tag", "search_read", {
    domain: [["id", "in", tagIds]], fields: ["id", "name"], limit: 200,
  }) : [];
  const requirements = channel.prerequisite_channel_ids?.length ? await loadChannels([["id", "in", channel.prerequisite_channel_ids], ["is_published", "=", true]]) : [];
  const reviews = await odooTestCopy<Array<{ id: number; rating: number; feedback: string; partner_id: false | [number, string] }>>("rating.rating", "search_read", {
    domain: [["res_model", "=", "slide.channel"], ["res_id", "=", channel.id], ["consumed", "=", true], ["is_internal", "=", false]], fields: ["id", "rating", "feedback", "partner_id"], order: "rated_on desc", limit: 30,
  });
  const modules = mapModules(slides.map((slide) => ({ ...slide, tagNames: slideTags.filter((tag) => slide.tag_ids?.includes(tag.id)).map((tag) => tag.name) })));
  return {
    ...base,
    faq: [...(channel.description_html || "").matchAll(/<details\b[^>]*>\s*<summary\b[^>]*>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/gi)].map((match) => ({ question: stripHtml(match[1]), answer: stripHtml(match[2]) })).filter((item) => item.question && item.answer),
    outcomes: [] as string[],
    audience: "",
    prerequisites: requirements.filter(isRealOdooCourse).map((item) => item.name).join(" · "),
    reviews: reviews.map((review) => ({ id: String(review.id), rating: review.rating, feedback: stripHtml(review.feedback), author: review.partner_id ? review.partner_id[1] : "" })),
    essentials: "",
    recommendedTools: "",
    hasTrailer: false,
    modules,
    odooChannelId: channel.id,
    enroll: channel.enroll,
    backendUrl: `${config.origin}/odoo/action-website_slides.slide_channel_action_overview/${channel.id}`,
  };
}

export async function getOdooPublishedCourse(
  slugOrId: string,
  lookup: "slug" | "id" = "slug",
): Promise<PublishedAcademyCourseDetail | null> {
  const detail = await getOdooPublishedCourseWithMux(slugOrId, lookup);
  if (!detail) return null;
  return {
    id: detail.id,
    slug: detail.slug,
    title: detail.title,
    shortDescription: detail.shortDescription,
    description: detail.description,
    level: detail.level,
    accessModel: detail.accessModel,
    priceMinor: detail.priceMinor,
    currency: detail.currency,
    estimatedDurationMinutes: detail.estimatedDurationMinutes,
    lessonCount: detail.lessonCount,
    instructorName: detail.instructorName,
    academyChannelName: detail.academyChannelName,
    academyChannelSlug: detail.academyChannelSlug,
    coverUrl: detail.coverUrl,
    testCheckoutAvailable: detail.testCheckoutAvailable,
    outcomes: detail.outcomes,
    audience: detail.audience,
    prerequisites: detail.prerequisites,
    essentials: detail.essentials,
    recommendedTools: detail.recommendedTools,
    hasTrailer: detail.hasTrailer,
    reviews: detail.reviews,
    faq: detail.faq,
    modules: detail.modules.map((module) => ({
      id: module.id,
      title: module.title,
      summary: module.summary,
      position: module.position,
      lessons: module.lessons.map((lesson) => ({
        id: lesson.id,
        slug: lesson.slug,
        title: lesson.title,
        description: lesson.description,
        lessonType: lesson.lessonType,
        durationMs: lesson.durationMs,
        previewAvailable: lesson.previewAvailable,
        isIntro: lesson.isIntro,
        requiresSignIn: lesson.requiresSignIn,
        position: lesson.position,
      })),
    })),
  };
}

/** Resolve CRM / tag ids by name — never hard-code record ids. */
export async function resolveChannelTagId(tagName: string): Promise<number | null> {
  const tags = await loadTags();
  return tags.find((t) => t.name === tagName)?.id ?? null;
}

export { loadChannels, loadTags, productPriceMinor };
