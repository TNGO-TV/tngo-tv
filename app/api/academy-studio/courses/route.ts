import { getD1 } from "../../../../db";
import { ACADEMY_ACCESS_MODELS, ACADEMY_LEVELS, academyCurrency, academySlug, academyText, isOneOf, validAcademyIdempotencyKey } from "../../../../lib/domain/academy";
import { academyChannelAccessById, AcademyStudioInputError, academyStudioError, readAcademyStudioJson, requireAcademyStudio } from "../../../../lib/server/academy-studio";
import { sha256Hex } from "../../../../lib/server/crypto";
import { apiError } from "../../../../lib/server/request";
import { createStudioTemplateDraft, listStudioTemplates } from "../../../../lib/domain/studio-templates/index.js";

type Input = { academyChannelId?: unknown; instructorChannelId?: unknown; title?: unknown; shortDescription?: unknown; level?: unknown; accessModel?: unknown; priceMinor?: unknown; currency?: unknown; templateId?: unknown };

export async function POST(request: Request) {
  const auth = await requireAcademyStudio(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const key = request.headers.get("idempotency-key")?.trim() ?? "";
  if (!validAcademyIdempotencyKey(key)) return apiError("ACADEMY_IDEMPOTENCY_KEY_REQUIRED", "A valid retry key is required.");
  try {
    const input = await readAcademyStudioJson<Input>(request);
    const templateId = input.templateId ?? "";
    if (typeof templateId !== "string" || (templateId !== "" && !listStudioTemplates({ audience: "academy" }).some(template => template.id === templateId))) {
      throw new AcademyStudioInputError("ACADEMY_TEMPLATE_INVALID", "Choose an available learning template.");
    }
    const template = templateId ? createStudioTemplateDraft(templateId) : null;
    const title = academyText(input.title, 140);
    const shortDescription = academyText(input.shortDescription, 240);
    const slug = academySlug(title);
    const level = input.level;
    const accessModel = input.accessModel;
    const currency = academyCurrency(input.currency) || "USD";
    const priceMinor = Number(input.priceMinor ?? 0);
    const academyChannelId = academyText(input.academyChannelId, 200);
    let instructorChannelId = academyText(input.instructorChannelId, 200) || null;
    if (title.length < 4 || shortDescription.length < 20 || !slug) throw new AcademyStudioInputError("ACADEMY_COURSE_BRIEF_REQUIRED", "Enter a real course title and a clear short description.");
    if (!isOneOf(level, ACADEMY_LEVELS) || !isOneOf(accessModel, ACADEMY_ACCESS_MODELS)) throw new AcademyStudioInputError("ACADEMY_COURSE_FORMAT_INVALID", "Choose a valid level and access model.");
    if (!Number.isSafeInteger(priceMinor) || priceMinor < 0 || (accessModel === "paid" && priceMinor <= 0) || (accessModel === "free" && priceMinor !== 0)) throw new AcademyStudioInputError("ACADEMY_COURSE_PRICE_INVALID", "Set a positive paid-course price, or use free access with no price.");
    if (accessModel === "paid" && currency !== "USD") throw new AcademyStudioInputError("ACADEMY_COURSE_CURRENCY_INVALID", "Stripe test checkout currently supports paid courses in USD only.");

    const db = getD1();
    const academyChannel = await db.prepare(`SELECT id FROM channels WHERE organization_id='org_tngo' AND id=? AND channel_type='platform' AND slug IN ('academy','firearms-101','range-days','precision-rifle','reloading','tactical-training','range-day','competition-shooting','gunsmith','skills') AND verification_status='verified' AND publishing_status='active' LIMIT 1`).bind(academyChannelId).first<{ id: string }>();
    if (!academyChannel) throw new AcademyStudioInputError("ACADEMY_CHANNEL_INVALID", "Choose an Academy subject.");

    if (!auth.principal.isOwner) {
      instructorChannelId ||= auth.principal.channels.find((channel) => channel.channelType === "instructor" && academyChannelAccessById(auth.principal, channel.id, "brand_editor"))?.id ?? null;
      if (!instructorChannelId || !academyChannelAccessById(auth.principal, instructorChannelId, "brand_editor")) throw new AcademyStudioInputError("ACADEMY_INSTRUCTOR_SCOPE_REQUIRED", "An approved instructor workspace is required.", 403);
    }
    if (instructorChannelId) {
      const instructor = await db.prepare(`
        SELECT profile.channel_id AS id FROM academy_instructor_profiles profile
        JOIN channels channel ON channel.id=profile.channel_id AND channel.organization_id=profile.organization_id
        JOIN channel_studio_workspaces workspace ON workspace.channel_id=channel.id AND workspace.organization_id=channel.organization_id AND workspace.status='active'
        WHERE profile.organization_id='org_tngo' AND profile.channel_id=? AND profile.verification_status='verified' AND profile.status='active'
          AND channel.channel_type='instructor' AND channel.verification_status='verified' AND channel.publishing_status='active' LIMIT 1
      `).bind(instructorChannelId).first<{ id: string }>();
      if (!instructor) throw new AcademyStudioInputError("ACADEMY_INSTRUCTOR_NOT_APPROVED", "Assign a verified, active TNGO instructor.", 409);
    }

    const normalized = { academyChannelId, instructorChannelId, title, shortDescription, level, accessModel, priceMinor, currency,
      ...(template ? { templateId, templateVersion: template.schemaVersion, sections: template.sections } : {}) };
    const requestHash = await sha256Hex(JSON.stringify(normalized));
    const existing = await db.prepare(`
      SELECT course.programme_id AS id, course.create_request_sha256 AS requestHash, programme.slug, programme.title, course.version
      FROM academy_courses course JOIN programmes programme ON programme.id=course.programme_id
      WHERE course.organization_id='org_tngo' AND course.created_by=? AND course.create_idempotency_key=? LIMIT 1
    `).bind(auth.principal.actor, key).first<{ id:string; requestHash:string; slug:string; title:string; version:number }>();
    if (existing) {
      if (existing.requestHash !== requestHash) throw new AcademyStudioInputError("ACADEMY_IDEMPOTENCY_CONFLICT", "That retry key belongs to a different course brief.", 409);
      return Response.json({ course: existing, replayed: true }, { headers: { "cache-control": "private, no-store" } });
    }

    const id = `programme_academy_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const modules = await Promise.all((template?.sections ?? []).map(async (section, position) => {
      const moduleId = `academy_module_${crypto.randomUUID()}`;
      const moduleHash = await sha256Hex(JSON.stringify({ courseId: id, title: section.title, description: section.summary }));
      return db.prepare(`INSERT INTO academy_modules (id,organization_id,course_id,slug,title,description,sort_order,status,create_idempotency_key,create_request_sha256,created_by,updated_by,version,created_at,updated_at)
        VALUES (?,'org_tngo',?,?,?,?,?,'draft',?,?,?,?,1,?,?)`)
        .bind(moduleId, id, academySlug(section.title), section.title, section.summary, (position + 1) * 10,
          `template:${id}:${position}`, moduleHash, auth.principal.actor, auth.principal.actor, now, now);
    }));
    const results = await db.batch([
      db.prepare(`INSERT INTO programmes (id,organization_id,channel_id,slug,title,synopsis,classification,status,rights_confirmed,disclosure,version,created_by,created_at,updated_at) VALUES (?,'org_tngo',?,?,?,?, 'academy_course','draft',0,'TNGO Academy course. Instructor identity and commercial relationships are disclosed separately.',1,?,?,?)`).bind(id, academyChannelId, slug, title, shortDescription, auth.principal.actor, now, now),
      db.prepare(`INSERT INTO academy_courses (programme_id,organization_id,academy_channel_id,instructor_channel_id,short_description,description,outcomes_json,audience,prerequisites,level,access_model,price_minor,currency,duration_seconds,status,automatic_publish,automatic_syndication,create_idempotency_key,create_request_sha256,created_by,updated_by,version,created_at,updated_at) VALUES (?,'org_tngo',?,?,?,'','[]','','',?,?,?,?,0,'draft',0,0,?,?,?,?,1,?,?)`).bind(id, academyChannelId, instructorChannelId, shortDescription, level, accessModel, priceMinor, currency, key, requestHash, auth.principal.actor, auth.principal.actor, now, now),
      ...modules,
    ]);
    if (!results.every((result) => result.success)) throw new Error("course create batch failed");
    return Response.json({ course: { id, slug, title, version: 1 }, ...(template ? { template: { id: templateId, moduleCount: modules.length } } : {}), publication: { automatic: false }, syndication: { automatic: false } }, { status: 201, headers: { "cache-control": "private, no-store" } });
  } catch (reason) { return academyStudioError(reason); }
}
