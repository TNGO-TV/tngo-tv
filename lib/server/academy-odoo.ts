import { env } from "cloudflare:workers";
import {
  assertOdooTestCopyDb,
  odooTestCopy,
  odooTestCopyConfigured,
  OdooTestCopyError,
  ODOO_TEST_ORIGIN,
} from "./odoo-test-copy";
import type { PublishedAcademyCourse, PublishedAcademyCourseDetail } from "./academy-public";

const CHANNEL_SLUGS: Record<string, string> = {
  "Firearms 101": "firearms-101",
  "Range Day": "range-day",
  "Competition Shooting": "competition-shooting",
  Gunsmith: "gunsmith",
  Skills: "skills",
};

type OdooChannel = {
  id: number;
  name: string;
  description?: string;
  description_short?: string;
  description_html?: string;
  enroll: "public" | "invite" | "payment";
  is_published: boolean;
  tag_ids: number[];
  total_slides: number;
  total_time: number;
  product_id: false | [number, string];
  user_id: false | [number, string];
  website_url?: string;
};

type OdooTag = { id: number; name: string; group_id: [number, string] };
type OdooSlide = {
  id: number;
  name: string;
  channel_id: [number, string];
  is_category: boolean;
  slide_category: string;
  sequence: number;
  completion_time: number;
  x_mux_playback_id?: string;
  x_mux_asset_id?: string;
  category_id?: false | [number, string];
  is_published: boolean;
};

function stripHtml(value: string | undefined | null): string {
  if (!value) return "";
  return value.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function channelSlugFromTags(tagIds: number[], tags: OdooTag[]): { name: string; slug: string } {
  for (const id of tagIds) {
    const tag = tags.find((t) => t.id === id);
    if (tag && CHANNEL_SLUGS[tag.name]) return { name: tag.name, slug: CHANNEL_SLUGS[tag.name] };
  }
  return { name: "Academy", slug: "academy" };
}

function courseSlug(channel: OdooChannel): string {
  const fromUrl = channel.website_url?.split("/").filter(Boolean).pop();
  if (fromUrl) return fromUrl;
  return `course-${channel.id}`;
}

function courseId(channelId: number): string {
  return `odoo_${channelId}`;
}

export function parseOdooCourseId(id: string): number | null {
  const m = /^odoo_(\d+)$/.exec(id);
  return m ? Number(m[1]) : null;
}

function mapCourse(channel: OdooChannel, tags: OdooTag[], priceMinor: number | null): PublishedAcademyCourse {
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

async function loadTags(): Promise<OdooTag[]> {
  return odooTestCopy<OdooTag[]>("slide.channel.tag", "search_read", {
    domain: [],
    fields: ["id", "name", "group_id"],
    limit: 100,
  });
}

async function loadChannels(domain: unknown[] = [["is_published", "=", true]]): Promise<OdooChannel[]> {
  return odooTestCopy<OdooChannel[]>("slide.channel", "search_read", {
    domain,
    fields: [
      "id", "name", "description", "description_short", "description_html",
      "enroll", "is_published", "tag_ids", "total_slides", "total_time",
      "product_id", "user_id", "website_url",
    ],
    limit: 60,
    order: "id asc",
  });
}

async function productPriceMinor(productId: number | null): Promise<number | null> {
  if (!productId) return null;
  const rows = await odooTestCopy<Array<{ list_price: number }>>("product.product", "search_read", {
    domain: [["id", "=", productId]],
    fields: ["list_price"],
    limit: 1,
  });
  const price = rows[0]?.list_price;
  if (price == null) return null;
  return Math.round(Number(price) * 100);
}

export async function listOdooPublishedCourses(channelSlug?: string): Promise<PublishedAcademyCourse[]> {
  if (!odooTestCopyConfigured()) return [];
  await assertOdooTestCopyDb();
  const [channels, tags] = await Promise.all([loadChannels(), loadTags()]);
  const out: PublishedAcademyCourse[] = [];
  for (const channel of channels) {
    const mapped = mapCourse(
      channel,
      tags,
      channel.product_id ? await productPriceMinor(channel.product_id[0]) : null,
    );
    if (channelSlug && mapped.academyChannelSlug !== channelSlug) continue;
    out.push(mapped);
  }
  return out;
}

export async function getOdooPublishedCourseWithMux(slugOrId: string, lookup: "slug" | "id" = "slug") {
  if (!odooTestCopyConfigured()) return null;
  await assertOdooTestCopyDb();
  let channel: OdooChannel | undefined;
  if (lookup === "id") {
    const id = parseOdooCourseId(slugOrId) ?? (/^\d+$/.test(slugOrId) ? Number(slugOrId) : null);
    if (id == null) return null;
    channel = (await loadChannels([["id", "=", id], ["is_published", "=", true]]))[0];
  } else {
    channel = (await loadChannels()).find((c) => courseSlug(c) === slugOrId || courseId(c.id) === slugOrId);
  }
  if (!channel) return null;
  const tags = await loadTags();
  const base = mapCourse(channel, tags, channel.product_id ? await productPriceMinor(channel.product_id[0]) : null);
  const slides = await odooTestCopy<OdooSlide[]>("slide.slide", "search_read", {
    domain: [["channel_id", "=", channel.id], ["is_published", "=", true]],
    fields: [
      "id", "name", "channel_id", "is_category", "slide_category", "sequence",
      "completion_time", "x_mux_playback_id", "x_mux_asset_id", "category_id", "is_published",
    ],
    limit: 200,
    order: "sequence asc, id asc",
  });
  const sections = slides.filter((s) => s.is_category);
  const lessons = slides.filter((s) => !s.is_category);
  const modules = (sections.length ? sections : [{ id: 0, name: "Lessons", sequence: 0, is_category: true } as OdooSlide]).map((section, index) => {
    let assigned: OdooSlide[];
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
  return {
    ...base,
    outcomes: [] as string[],
    audience: "",
    prerequisites: "",
    essentials: "",
    recommendedTools: "",
    hasTrailer: false,
    modules,
    odooChannelId: channel.id,
    enroll: channel.enroll,
    backendUrl: `${ODOO_TEST_ORIGIN}/odoo/action-website_slides.slide_channel_action_overview/${channel.id}`,
  };
}

export async function findOrCreatePartner(input: {
  email: string;
  name: string;
  clerkUserId?: string | null;
}): Promise<number> {
  await assertOdooTestCopyDb();
  const email = input.email.trim().toLowerCase();
  const existing = await odooTestCopy<Array<{ id: number }>>("res.partner", "search_read", {
    domain: [["email", "=ilike", email]],
    fields: ["id"],
    limit: 1,
  });
  if (existing[0]) {
    if (input.clerkUserId) {
      // Store Clerk link in comment if no dedicated field (avoid inventing x_ without ensuring it exists)
      await odooTestCopy("res.partner", "write", {
        ids: [existing[0].id],
        vals: { comment: `clerk:${input.clerkUserId}` },
      }).catch(() => undefined);
    }
    return existing[0].id;
  }
  const ids = await odooTestCopy<number[]>("res.partner", "create", {
    vals_list: [{
      name: input.name || email,
      email,
      company_id: 1,
      comment: input.clerkUserId ? `clerk:${input.clerkUserId}` : "",
      type: "contact",
    }],
  });
  return Array.isArray(ids) ? ids[0] : ids;
}

export async function enrolPartnerInChannel(partnerId: number, channelId: number): Promise<number> {
  await assertOdooTestCopyDb();
  const existing = await odooTestCopy<Array<{ id: number }>>("slide.channel.partner", "search_read", {
    domain: [["partner_id", "=", partnerId], ["channel_id", "=", channelId]],
    fields: ["id"],
    limit: 1,
  });
  if (existing[0]) return existing[0].id;
  const ids = await odooTestCopy<number[]>("slide.channel.partner", "create", {
    vals_list: [{ partner_id: partnerId, channel_id: channelId }],
  });
  return Array.isArray(ids) ? ids[0] : ids;
}

export async function markSlideCompleted(partnerId: number, slideId: number, channelId: number): Promise<void> {
  await assertOdooTestCopyDb();
  const existing = await odooTestCopy<Array<{ id: number }>>("slide.slide.partner", "search_read", {
    domain: [["partner_id", "=", partnerId], ["slide_id", "=", slideId]],
    fields: ["id"],
    limit: 1,
  });
  if (existing[0]) {
    await odooTestCopy("slide.slide.partner", "write", {
      ids: [existing[0].id],
      vals: { completed: true },
    });
    return;
  }
  await odooTestCopy("slide.slide.partner", "create", {
    vals_list: [{ partner_id: partnerId, slide_id: slideId, channel_id: channelId, completed: true }],
  });
}

export async function createInstructorCrmLead(input: {
  name: string;
  email: string;
  phone: string;
  country: string;
  channels: string[];
  experience: string;
  credentials: string;
  sampleVideoUrl: string;
  socialLinks: string;
  certificationLinks: string[];
}): Promise<{ leadId: number; teamId: number; backendUrl: string }> {
  await assertOdooTestCopyDb();
  const team = (await odooTestCopy<Array<{ id: number }>>("crm.team", "search_read", {
    domain: [["name", "=", "Instructors"]],
    fields: ["id"],
    limit: 1,
  }))[0];
  if (!team) throw new OdooTestCopyError("ODOO_CRM_TEAM_MISSING", "Instructors team missing.", 503);
  const stage = (await odooTestCopy<Array<{ id: number }>>("crm.stage", "search_read", {
    domain: [["name", "=", "New Enquiry"], ["team_ids", "in", [team.id]]],
    fields: ["id"],
    limit: 1,
  }))[0];

  // Ensure crm.tag per channel
  const tagIds: number[] = [];
  for (const channel of input.channels) {
    const label = channel;
    let tag = (await odooTestCopy<Array<{ id: number }>>("crm.tag", "search_read", {
      domain: [["name", "=", label]],
      fields: ["id"],
      limit: 1,
    }))[0];
    if (!tag) {
      const ids = await odooTestCopy<number[]>("crm.tag", "create", { vals_list: [{ name: label }] });
      tag = { id: Array.isArray(ids) ? ids[0] : ids };
    }
    tagIds.push(tag.id);
  }

  const description = [
    `Channels: ${input.channels.join(", ")}`,
    `Country: ${input.country}`,
    "",
    "Experience:",
    input.experience,
    "",
    "Credentials:",
    input.credentials,
    "",
    `Sample video: ${input.sampleVideoUrl}`,
    `Social: ${input.socialLinks}`,
    input.certificationLinks.length ? `Certification links: ${input.certificationLinks.join(", ")}` : "",
    "Agreed to instructor terms: yes",
  ].filter(Boolean).join("\n");

  const ids = await odooTestCopy<number[]>("crm.lead", "create", {
    vals_list: [{
      name: `Teach on TNGO — ${input.name}`,
      contact_name: input.name,
      email_from: input.email,
      phone: input.phone,
      description,
      type: "opportunity",
      team_id: team.id,
      stage_id: stage?.id,
      tag_ids: [[6, 0, tagIds]],
      company_id: 1,
    }],
  });
  const leadId = Array.isArray(ids) ? ids[0] : ids;
  return {
    leadId,
    teamId: team.id,
    backendUrl: `${ODOO_TEST_ORIGIN}/odoo/crm.lead/${leadId}`,
  };
}

export async function createAcademyEnquiryLead(input: {
  name: string;
  email: string;
  courseTitle: string;
  message?: string;
}): Promise<number> {
  await assertOdooTestCopyDb();
  const team = (await odooTestCopy<Array<{ id: number }>>("crm.team", "search_read", {
    domain: [["name", "=", "Academy"]],
    fields: ["id"],
    limit: 1,
  }))[0];
  if (!team) throw new OdooTestCopyError("ODOO_CRM_TEAM_MISSING", "Academy team missing.", 503);
  const stage = (await odooTestCopy<Array<{ id: number }>>("crm.stage", "search_read", {
    domain: [["name", "=", "New"], ["team_ids", "in", [team.id]]],
    fields: ["id"],
    limit: 1,
  }))[0];
  const ids = await odooTestCopy<number[]>("crm.lead", "create", {
    vals_list: [{
      name: `Academy enquiry — ${input.courseTitle}`,
      contact_name: input.name,
      email_from: input.email,
      description: input.message || "",
      type: "opportunity",
      team_id: team.id,
      stage_id: stage?.id,
      company_id: 1,
    }],
  });
  return Array.isArray(ids) ? ids[0] : ids;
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
        position: lesson.position,
      })),
    })),
  };
}

export { OdooTestCopyError, odooTestCopyConfigured };
