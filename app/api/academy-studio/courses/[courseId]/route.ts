import { getD1 } from "../../../../../db";
import { ACADEMY_ACCESS_MODELS, ACADEMY_LEVELS, academyCurrency, academyStringList, academyText, isOneOf } from "../../../../../lib/domain/academy";
import { AcademyStudioInputError, academyStudioError, readAcademyStudioJson, requireAcademyCourse } from "../../../../../lib/server/academy-studio";

type Context = { params: Promise<{ courseId: string }> };
type Input = { expectedVersion?: unknown; title?: unknown; shortDescription?: unknown; description?: unknown; outcomes?: unknown; audience?: unknown; prerequisites?: unknown; essentials?: unknown; recommendedTools?: unknown; level?: unknown; accessModel?: unknown; priceMinor?: unknown; currency?: unknown; estimatedDurationMinutes?: unknown; instructorChannelId?: unknown };

export async function PATCH(request: Request, context: Context) {
  const { courseId } = await context.params;
  const auth = await requireAcademyCourse(request, courseId, "brand_editor", { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const input = await readAcademyStudioJson<Input>(request);
    const expectedVersion = Number(input.expectedVersion);
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1 || auth.course.version !== expectedVersion) throw new AcademyStudioInputError("ACADEMY_COURSE_VERSION_CONFLICT", "This course changed. Refresh before saving again.", 409);
    if (auth.course.status !== "draft") throw new AcademyStudioInputError("ACADEMY_COURSE_LOCKED", "Only a draft course can be edited.", 409);
    const title = academyText(input.title, 140), shortDescription = academyText(input.shortDescription, 240), description = academyText(input.description, 5000);
    const outcomes = academyStringList(input.outcomes), audience = academyText(input.audience, 1200), prerequisites = academyText(input.prerequisites, 1200);
    for (const value of [input.essentials, input.recommendedTools]) {
      if (value !== undefined && (typeof value !== "string" || value.length > 3000)) throw new AcademyStudioInputError("ACADEMY_RESOURCES_INVALID", "Keep each course resource section within 3,000 characters.");
    }
    const essentials = typeof input.essentials === "string" ? input.essentials.trim() : null;
    const recommendedTools = typeof input.recommendedTools === "string" ? input.recommendedTools.trim() : null;
    const level = input.level, accessModel = input.accessModel, currency = academyCurrency(input.currency) || "USD", priceMinor = Number(input.priceMinor ?? 0);
    const minutes = input.estimatedDurationMinutes == null ? 0 : Number(input.estimatedDurationMinutes);
    let instructorChannelId = academyText(input.instructorChannelId, 200) || null;
    if (title.length < 4 || shortDescription.length < 20) throw new AcademyStudioInputError("ACADEMY_COURSE_BRIEF_REQUIRED", "Keep a real title and clear short description.");
    if (!isOneOf(level, ACADEMY_LEVELS) || !isOneOf(accessModel, ACADEMY_ACCESS_MODELS)) throw new AcademyStudioInputError("ACADEMY_COURSE_FORMAT_INVALID", "Choose a valid level and access model.");
    if (!Number.isSafeInteger(priceMinor) || priceMinor < 0 || (accessModel === "paid" && priceMinor <= 0) || (accessModel === "free" && priceMinor !== 0)) throw new AcademyStudioInputError("ACADEMY_COURSE_PRICE_INVALID", "Set a positive paid-course price, or use free access with no price.");
    if (accessModel === "paid" && currency !== "USD") throw new AcademyStudioInputError("ACADEMY_COURSE_CURRENCY_INVALID", "Stripe test checkout currently supports paid courses in USD only.");
    if (!Number.isSafeInteger(minutes) || minutes < 0 || minutes > 10000) throw new AcademyStudioInputError("ACADEMY_DURATION_INVALID", "Enter a realistic course duration.");
    if (!auth.principal.isOwner) instructorChannelId = auth.course.instructorChannelId;
    const db = getD1();
    if (instructorChannelId) {
      const approved = await db.prepare(`SELECT 1 AS ok FROM academy_instructor_profiles profile JOIN channels channel ON channel.id=profile.channel_id AND channel.organization_id=profile.organization_id WHERE profile.organization_id='org_tngo' AND profile.channel_id=? AND profile.verification_status='verified' AND profile.status='active' AND channel.verification_status='verified' AND channel.publishing_status='active' LIMIT 1`).bind(instructorChannelId).first();
      if (!approved) throw new AcademyStudioInputError("ACADEMY_INSTRUCTOR_NOT_APPROVED", "Assign a verified, active TNGO instructor.", 409);
    }
    const mutationId = `academy_mutation_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const results = await db.batch([
      db.prepare(`UPDATE academy_courses SET instructor_channel_id=?,short_description=?,description=?,outcomes_json=?,audience=?,prerequisites=?,essentials=COALESCE(?,essentials),recommended_tools=COALESCE(?,recommended_tools),level=?,access_model=?,price_minor=?,currency=?,duration_seconds=?,updated_by=?,updated_at=?,last_mutation_id=?,version=version+1 WHERE organization_id='org_tngo' AND programme_id=? AND status='draft' AND version=?`).bind(instructorChannelId,shortDescription,description,JSON.stringify(outcomes),audience,prerequisites,essentials,recommendedTools,level,accessModel,priceMinor,currency,minutes*60,auth.principal.actor,now,mutationId,courseId,expectedVersion),
      db.prepare(`UPDATE programmes SET title=?,synopsis=?,updated_at=?,version=version+1 WHERE organization_id='org_tngo' AND id=? AND status='draft' AND EXISTS (SELECT 1 FROM academy_courses course WHERE course.programme_id=programmes.id AND course.version=? AND course.last_mutation_id=?)`).bind(title,shortDescription,now,courseId,expectedVersion+1,mutationId),
    ]);
    if (Number(results[0]?.meta.changes ?? 0) !== 1 || Number(results[1]?.meta.changes ?? 0) !== 1) throw new AcademyStudioInputError("ACADEMY_COURSE_VERSION_CONFLICT", "This course changed. Refresh before saving again.", 409);
    return Response.json({ course: { id: courseId, version: expectedVersion + 1 } }, { headers: { "cache-control": "private, no-store" } });
  } catch (reason) { return academyStudioError(reason); }
}
