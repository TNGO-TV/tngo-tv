import { getD1 } from "../../../db";
import { odooTestCopy, assertOdooTestCopyDb } from "../odoo-test-copy";
import { AcademyStudioInputError, type AcademyStudioPrincipal } from "../academy-studio";
import { getAcademyOdooConfig } from "./config";
import { invalidateCatalogueCache } from "./catalogue";
import { OdooFields, type OdooSlideSlideRow, type OdooSlideChannelRow } from "./schema";
import { readQuiz } from "./lesson-content";

function invalid(message = "Invalid course change."): never { throw new AcademyStudioInputError("ACADEMY_STUDIO_INVALID", message, 400); }
function forbidden(): never { throw new AcademyStudioInputError("ACADEMY_STUDIO_ACCESS_REQUIRED", "Course access required.", 403); }
function text(value: unknown, limit: number) { if (typeof value !== "string" || !value.trim() || value.length > limit) invalid(); return value.trim(); }
export async function studioCourses(principal: AcademyStudioPrincipal) {
  if (getAcademyOdooConfig().target !== "test") forbidden();
  await assertOdooTestCopyDb();
  const users = await odooTestCopy<Array<{ id: number }>>("res.users", "search_read", { domain: [["partner_id.email", "=ilike", principal.actor], ["active", "=", true]], fields: ["id"], limit: 2 });
  if (!principal.isOwner && users.length !== 1) forbidden();
  const courses = await odooTestCopy<OdooSlideChannelRow[]>("slide.channel", "search_read", { domain: principal.isOwner ? [] : [["user_id", "=", users[0].id]], fields: ["id", "name", "product_id", "user_id", "is_published", "enroll"], limit: 200 });
  return courses.filter((course) => !/\b(test|demo|example|sample|fixture)\b/i.test(course.name));
}
export async function studioCourse(principal: AcademyStudioPrincipal, channelId: number) {
  const channel = (await studioCourses(principal)).find((course) => course.id === channelId);
  if (!channel) forbidden();
  const lessons = await odooTestCopy<OdooSlideSlideRow[]>("slide.slide", "search_read", { domain: [["channel_id", "=", channelId]], fields: [...OdooFields["slide.slide"]], order: "sequence,id", limit: 1000 });
  const tags = await odooTestCopy<Array<{ id: number; name: string }>>("slide.tag", "search_read", { domain: [["id", "in", [...new Set(lessons.flatMap((lesson) => lesson.tag_ids ?? []))]]], fields: ["id", "name"], limit: 500 });
  const product = channel.product_id ? (await odooTestCopy<Array<{ id: number; name: string; list_price: number; currency_id: [number, string] }>>("product.product", "search_read", { domain: [["id", "=", channel.product_id[0]]], fields: ["id", "name", "list_price", "currency_id"], limit: 1 }))[0] : null;
  const quizzes = await Promise.all(lessons.filter((lesson) => lesson.slide_category === "quiz").map(async (lesson) => ({ lessonId: lesson.id, ...await readQuiz(lesson.id) })));
  return { channel, quizzes, lessons: lessons.map((lesson) => ({ ...lesson, tags: tags.filter((tag) => lesson.tag_ids?.includes(tag.id)).map((tag) => tag.name) })), product };
}
async function tagId(name: string) {
  const tag = (await odooTestCopy<Array<{ id: number }>>("slide.tag", "search_read", { domain: [["name", "=", name]], fields: ["id"], limit: 1 }))[0];
  if (tag) return tag.id;
  return (await odooTestCopy<number[]>("slide.tag", "create", { vals_list: [{ name }] }))[0];
}
export async function mutateStudioCourse(principal: AcademyStudioPrincipal, channelId: number, input: Record<string, unknown>) {
  if (!principal.isOwner && !principal.channels.some((channel) => channel.channelType === "instructor" && ["brand_admin", "brand_editor"].includes(channel.role))) forbidden();
  const current = await studioCourse(principal, channelId);
  const lesson = current.lessons.find((item) => item.id === input.lessonId);
  if (input.action === "add") {
    const category = input.category;
    if (!["video", "document", "quiz", "article", "infographic"].includes(String(category))) invalid();
    await odooTestCopy("slide.slide", "create", { vals_list: [{ channel_id: channelId, name: text(input.name, 200), slide_category: category, is_category: input.section === true, is_published: false, sequence: Math.max(0, ...current.lessons.map((item) => item.sequence)) + 1 }] });
  } else if (input.action === "reorder") {
    const ids = input.ids;
    if (!Array.isArray(ids) || ids.length !== current.lessons.length || new Set(ids).size !== ids.length || ids.some((id) => !current.lessons.some((item) => item.id === id))) invalid();
    const intro = current.lessons.find((item) => item.tags.includes("intro"));
    if (intro && ids[0] !== intro.id) invalid("Intro stays first.");
    for (let index = 0; index < ids.length; index++) await odooTestCopy("slide.slide", "write", { ids: [ids[index]], vals: { sequence: index } });
  } else if (input.action === "preview") {
    if (!lesson || lesson.is_category || typeof input.free !== "boolean") invalid();
    if (lesson.tags.includes("intro") && !input.free) invalid("Intro must be free.");
    await odooTestCopy("slide.slide", "write", { ids: [lesson.id], vals: { is_preview: input.free } });
  } else if (input.action === "signin") {
    if (typeof input.required !== "boolean") invalid();
    const tag = await tagId("sign-in-required");
    const ids = current.lessons.filter((item) => item.is_preview && !item.tags.includes("intro")).map((item) => item.id);
    if (ids.length) await odooTestCopy("slide.slide", "write", { ids, vals: { tag_ids: [[input.required ? 4 : 3, tag]] } });
  } else if (input.action === "intro") {
    if (!lesson || lesson.slide_category !== "video" || !(lesson.completion_time > 0 && lesson.completion_time <= 2 / 60) || !lesson.x_mux_playback_id) invalid("Intro must be a video of two minutes or less.");
    const tag = await tagId("intro");
    const previous = current.lessons.filter((item) => item.tags.includes("intro") && item.id !== lesson.id);
    for (const item of previous) await odooTestCopy("slide.slide", "write", { ids: [item.id], vals: { tag_ids: [[3, tag]], sequence: item.sequence + 1 } });
    await odooTestCopy("slide.slide", "write", { ids: [lesson.id], vals: { is_preview: true, sequence: 0, tag_ids: [[4, tag]], category_id: false } });
  } else if (input.action === "pricing") {
    if (!current.product || typeof input.price !== "number" || !Number.isFinite(input.price) || input.price < 0 || input.price > 1000000) invalid();
    const usages = await odooTestCopy<Array<{ id: number }>>("slide.channel", "search_read", { domain: [["product_id", "=", current.product.id]], fields: ["id"], limit: 2 });
    if (usages.length !== 1 || usages[0].id !== channelId) invalid("This product is shared; owner review required.");
    await odooTestCopy("product.product", "write", { ids: [current.product.id], vals: { list_price: input.price } });
    await odooTestCopy("slide.channel", "write", { ids: [channelId], vals: { enroll: input.price > 0 ? "payment" : "public" } });
  } else if (input.action === "question") {
    if (!lesson || lesson.slide_category !== "quiz") invalid();
    const answers = input.answers;
    if (!Array.isArray(answers) || answers.length < 2 || answers.length > 20 || typeof input.correct !== "number" || !Number.isSafeInteger(input.correct) || input.correct < 0 || input.correct >= answers.length) invalid();
    const quiz = await readQuiz(lesson.id);
    const vals = { question: text(input.question, 2000), answer_ids: answers.map((answer, index) => [0, 0, { text_value: text(answer, 2000), is_correct: index === input.correct, sequence: index }]) };
    if (input.questionId !== undefined) {
      if (!quiz.questions.some((question) => question.id === input.questionId)) invalid();
      const previousAnswers = quiz.answers.filter((answer) => answer.question_id[0] === input.questionId);
      await odooTestCopy("slide.question", "write", { ids: [input.questionId], vals: { ...vals, answer_ids: [...previousAnswers.map((answer) => [2, answer.id]), ...vals.answer_ids] } });
    } else await odooTestCopy("slide.question", "create", { vals_list: [{ slide_id: lesson.id, sequence: quiz.questions.length + 1, ...vals }] });
  } else invalid();
  invalidateCatalogueCache();
  return studioCourse(principal, channelId);
}

/** Complete native result sets; never present truncated totals as revenue or progress. */
async function pagedRead<T extends unknown[]>(model: string, method: "search_read", args: Record<string, unknown>): Promise<T> {
  const result: unknown[] = [];
  for (let offset = 0; offset < 50000; offset += 1000) {
    const rows = await odooTestCopy<unknown[]>(model, method, { ...args, order: "id", limit: 1000, offset });
    result.push(...rows);
    if (rows.length < 1000) return result as T;
  }
  throw new AcademyStudioInputError("ACADEMY_ANALYTICS_LIMIT", "This report is unavailable.", 503);
}

export async function studioStudents(principal: AcademyStudioPrincipal, channelId: number) {
  await studioCourse(principal, channelId);
  return pagedRead<Array<{ id: number; partner_id: [number, string]; completion: number; member_status: string; create_date: string }>>("slide.channel.partner", "search_read", { domain: [["channel_id", "=", channelId]], fields: ["id", "partner_id", "completion", "member_status", "create_date"], order: "id desc", limit: 1000 });
}
export async function studioAnalytics(principal: AcademyStudioPrincipal, channelId: number, from: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !Number.isFinite(Date.parse(from))) invalid();
  const { channel, lessons, product } = await studioCourse(principal, channelId);
  const members = await studioStudents(principal, channelId);
  const orders = product ? await pagedRead<Array<{ price_subtotal: number; order_id: [number, string] }>>("sale.order.line", "search_read", { domain: [["product_id", "=", product.id], ["order_id.state", "in", ["sale", "done"]], ["order_id.date_order", ">=", from], ["order_id.transaction_ids.state", "=", "done"], ["currency_id", "=", product.currency_id[0]]], fields: ["price_subtotal", "order_id"], limit: 1000 }) : [];
  const ratings = await pagedRead<Array<{ rating: number }>>("rating.rating", "search_read", { domain: [["res_model", "=", "slide.channel"], ["res_id", "=", channel.id], ["consumed", "=", true], ["rated_on", ">=", from]], fields: ["rating"], limit: 1000 });
  const progress = await pagedRead<Array<{ slide_id: [number, string]; completed: boolean; quiz_attempts_count: number }>>("slide.slide.partner", "search_read", { domain: [["channel_id", "=", channelId]], fields: ["slide_id", "completed", "quiz_attempts_count"], limit: 10000 });
  const refunds = product ? await pagedRead<Array<{ price_subtotal: number }>>("account.move.line", "search_read", { domain: [["product_id", "=", product.id], ["move_id.move_type", "=", "out_refund"], ["move_id.state", "=", "posted"], ["move_id.invoice_date", ">=", from], ["currency_id", "=", product.currency_id[0]]], fields: ["price_subtotal"], limit: 1000 }) : [];
  const views = (await getD1().prepare("SELECT kind, COUNT(*) AS count FROM academy_odoo_view_events WHERE odoo_channel_id=? AND viewed_at>=? GROUP BY kind").bind(channelId, from).all<{ kind: string; count: number }>()).results;
  return {
    introViews: views.find((item) => item.kind === "intro")?.count ?? 0,
    freeLessonViews: views.find((item) => item.kind === "free_lesson")?.count ?? 0,
    refunds: refunds.reduce((total, item) => total + item.price_subtotal, 0),
    from, currency: product?.currency_id?.[1] ?? null,
    revenue: orders.reduce((total, order) => total + order.price_subtotal, 0), purchases: new Set(orders.map((order) => order.order_id[0])).size,
    enrolments: members.filter((member) => member.create_date >= from).length, activeStudents: members.filter((member) => member.member_status === "ongoing").length,
    averageRating: ratings.length ? ratings.reduce((total, rating) => total + rating.rating, 0) / ratings.length : null,
    lessons: lessons.filter((lesson) => !lesson.is_category).map((lesson) => { const attempts = progress.filter((row) => row.slide_id[0] === lesson.id); const completed = attempts.filter((row) => row.completed).length; return { id: lesson.id, title: lesson.name, type: lesson.slide_category, viewed: attempts.length, completed, passRate: lesson.slide_category === "quiz" && attempts.length ? completed / attempts.length * 100 : null }; }),
  };
}
