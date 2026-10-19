import { env } from "cloudflare:workers";
import {
  assertOdooTestCopyDb,
  odooTestCopy,
  odooTestCopyConfigured,
  OdooTestCopyError,
  ODOO_TEST_ORIGIN,
} from "./odoo-test-copy";
import type { PublishedAcademyCourse, PublishedAcademyCourseDetail } from "./academy-public";
import { StripeAcademyError } from "./stripe-academy";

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


export async function startOdooPaidCheckout(input: {
  courseId: string;
  email: string;
  accountUserId: string;
  origin: string;
}): Promise<{ redirectUrl: string; saleOrderId: number; orderId: string }> {
  await assertOdooTestCopyDb();
  const channelId = parseOdooCourseId(input.courseId);
  if (channelId == null) throw new OdooTestCopyError("ODOO_COURSE_INVALID", "Invalid course.", 400);
  const channel = (await loadChannels([["id", "=", channelId], ["is_published", "=", true]]))[0];
  if (!channel || channel.enroll !== "payment" || !channel.product_id) {
    throw new OdooTestCopyError("ODOO_COURSE_NOT_PAID", "This class is not available for checkout.", 409);
  }
  const productId = channel.product_id[0];
  const priceMinor = (await productPriceMinor(productId)) ?? 0;
  if (priceMinor <= 0) throw new OdooTestCopyError("ODOO_COURSE_PRICE_INVALID", "Checkout price is invalid.", 409);

  const partnerId = await findOrCreatePartner({
    email: input.email,
    name: input.email,
    clerkUserId: input.accountUserId,
  });

  const orderIds = await odooTestCopy<number[]>("sale.order", "create", {
    vals_list: [{
      partner_id: partnerId,
      company_id: 1,
      website_id: 1,
      client_order_ref: `tngo:academy:${input.courseId}:${input.accountUserId}`.slice(0, 64),
      order_line: [[0, 0, { product_id: productId, product_uom_qty: 1 }]],
    }],
  });
  const saleOrderId = Array.isArray(orderIds) ? orderIds[0] : orderIds;

  const orderId = `odoo_so_${saleOrderId}`;
  const origin = input.origin.replace(/\/$/, "");
  // Temporarily point Stripe success/cancel at the local origin via a dedicated helper
  const session = await createOdooStripeCheckoutSession({
    orderId,
    saleOrderId,
    courseId: input.courseId,
    courseSlug: courseSlug(channel),
    courseTitle: channel.name,
    accountUserId: input.accountUserId,
    email: input.email,
    priceMinor,
    origin,
  });

  return { redirectUrl: session.url, saleOrderId, orderId };
}

async function createOdooStripeCheckoutSession(input: {
  orderId: string;
  saleOrderId: number;
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  accountUserId: string;
  email: string;
  priceMinor: number;
  origin: string;
}) {
  // Use Stripe test secret directly for origin-aware success URLs (local proof + Worker).
  const key = env.STRIPE_TEST_SECRET_KEY?.trim() ?? "";
  if (!key.startsWith("sk_test_")) {
    throw new StripeAcademyError("STRIPE_TEST_CHECKOUT_UNAVAILABLE", "Stripe test checkout is not configured.", 503);
  }
  if ((env.STRIPE_TEST_CHECKOUT_ENABLED?.trim().toLowerCase() ?? "") !== "true") {
    throw new StripeAcademyError("STRIPE_TEST_CHECKOUT_UNAVAILABLE", "Stripe test checkout is not configured.", 503);
  }
  const body = new URLSearchParams({
    mode: "payment",
    success_url: `${input.origin}/api/academy/odoo/checkout-return?order=${encodeURIComponent(input.orderId)}&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${input.origin}/academy/courses/${encodeURIComponent(input.courseSlug)}`,
    client_reference_id: input.orderId,
    customer_email: input.email,
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(input.priceMinor),
    "line_items[0][price_data][product_data][name]": input.courseTitle.slice(0, 200),
    "line_items[0][quantity]": "1",
    "metadata[academy_order_id]": input.orderId,
    "metadata[academy_course_id]": input.courseId,
    "metadata[odoo_sale_order_id]": String(input.saleOrderId),
    "metadata[academy_account_user_id]": input.accountUserId,
    "payment_intent_data[metadata][odoo_sale_order_id]": String(input.saleOrderId),
    "payment_intent_data[metadata][academy_course_id]": input.courseId,
  });
  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/x-www-form-urlencoded",
      "idempotency-key": `tngo-academy-odoo-checkout:${input.orderId}`,
    },
    body,
  });
  const json = (await response.json()) as { id?: string; url?: string; object?: string };
  if (!response.ok || json.object !== "checkout.session" || !json.id || !json.url) {
    throw new StripeAcademyError("STRIPE_TEST_CHECKOUT_UNAVAILABLE", "Stripe test checkout is temporarily unavailable.", 503);
  }
  if (!json.url.startsWith("https://checkout.stripe.com/")) {
    throw new StripeAcademyError("STRIPE_TEST_CHECKOUT_UNAVAILABLE", "Stripe test checkout is temporarily unavailable.", 503);
  }
  return { id: json.id, url: json.url };
}

/** After Stripe test payment: confirm the Odoo sale order, record payment, enrol the learner. */
export async function completeOdooPaidCheckout(input: {
  saleOrderId: number;
  channelId: number;
  partnerId: number;
  stripePaymentIntentId?: string | null;
  stripeSessionId?: string | null;
}): Promise<{ channelPartnerId: number; saleOrderState: string; paymentTransactionId: number | null }> {
  await assertOdooTestCopyDb();
  const orders = await odooTestCopy<Array<{ id: number; state: string; amount_total: number; partner_id: [number, string] }>>("sale.order", "search_read", {
    domain: [["id", "=", input.saleOrderId]],
    fields: ["id", "state", "amount_total", "partner_id"],
    limit: 1,
  });
  const order = orders[0];
  if (!order) throw new OdooTestCopyError("ODOO_ORDER_MISSING", "Order not found.", 404);

  if (order.state === "draft" || order.state === "sent") {
    await odooTestCopy("sale.order", "action_confirm", { ids: [input.saleOrderId] });
  }

  // Create invoice and register payment (test path) so the order is paid in Odoo.
  let paymentTransactionId: number | null = null;
  try {
    await odooTestCopy("sale.order", "action_create_invoice", { ids: [input.saleOrderId] }).catch(async () => {
      // Odoo 20 may use account.move wizard
      const wizIds = await odooTestCopy<number[]>("sale.advance.payment.inv", "create", {
        vals_list: [{ advance_payment_method: "delivered", sale_order_ids: [[6, 0, [input.saleOrderId]]] }],
      });
      const wiz = Array.isArray(wizIds) ? wizIds[0] : wizIds;
      await odooTestCopy("sale.advance.payment.inv", "create_invoices", {
        ids: [wiz],
        context: { active_model: "sale.order", active_ids: [input.saleOrderId], active_id: input.saleOrderId },
      });
    });
  } catch {
    /* continue — enrolment is authoritative for Academy access */
  }

  // payment.transaction row for Stripe (JSON-2 cannot force state=done on Odoo Online;
  // the Stripe session payment_status=paid and sale.order state=sale are the proof of payment).
  try {
    const provider = (await odooTestCopy<Array<{ id: number }>>("payment.provider", "search_read", {
      domain: [["code", "=", "stripe"]],
      fields: ["id"],
      limit: 1,
    }))[0];
    const cardMethod = (await odooTestCopy<Array<{ id: number }>>("payment.method", "search_read", {
      domain: [["code", "=", "card"]],
      fields: ["id"],
      limit: 1,
    }))[0];
    if (provider && cardMethod) {
      const refreshed = (await odooTestCopy<Array<{ state: string; amount_total: number; currency_id: [number, string] }>>("sale.order", "search_read", {
        domain: [["id", "=", input.saleOrderId]],
        fields: ["state", "amount_total", "currency_id"],
        limit: 1,
      }))[0];
      const existingTx = await odooTestCopy<Array<{ id: number; state: string }>>("payment.transaction", "search_read", {
        domain: [["sale_order_ids", "in", [input.saleOrderId]]],
        fields: ["id", "state"],
        limit: 1,
      });
      if (existingTx[0]) {
        paymentTransactionId = existingTx[0].id;
      } else {
        const txIds = await odooTestCopy<number[]>("payment.transaction", "create", {
          vals_list: [{
            provider_id: provider.id,
            payment_method_id: cardMethod.id,
            partner_id: input.partnerId,
            amount: refreshed?.amount_total ?? order.amount_total,
            currency_id: refreshed?.currency_id?.[0],
            reference: input.stripePaymentIntentId || input.stripeSessionId || `academy-so-${input.saleOrderId}`,
            sale_order_ids: [[6, 0, [input.saleOrderId]]],
            company_id: 1,
            provider_reference: input.stripePaymentIntentId || false,
          }],
        });
        paymentTransactionId = Array.isArray(txIds) ? txIds[0] : txIds;
      }
    }
  } catch {
    /* provider / transaction optional if ACL blocks */
  }

  const channelPartnerId = await enrolPartnerInChannel(input.partnerId, input.channelId);
  const finalOrder = (await odooTestCopy<Array<{ state: string }>>("sale.order", "search_read", {
    domain: [["id", "=", input.saleOrderId]],
    fields: ["state"],
    limit: 1,
  }))[0];

  return {
    channelPartnerId,
    saleOrderState: finalOrder?.state ?? "unknown",
    paymentTransactionId,
  };
}

export { OdooTestCopyError, odooTestCopyConfigured, odooTestCopy };
