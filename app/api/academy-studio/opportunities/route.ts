import { logError } from "../../../../lib/server/log";
import { getD1 } from "../../../../db";
import { academyText, validAcademyIdempotencyKey } from "../../../../lib/domain/academy";
import {
  AcademyStudioInputError,
  academyStudioError,
  readAcademyStudioJson,
  requireAcademyOwner,
} from "../../../../lib/server/academy-studio";
import { sha256Hex } from "../../../../lib/server/crypto";
import { apiError } from "../../../../lib/server/request";

type Input = {
  title?: unknown;
  description?: unknown;
  opportunityType?: unknown;
  placementKey?: unknown;
  academyChannelId?: unknown;
  courseId?: unknown;
};
const types = new Set(["sponsorship", "presented_by", "resource_offer"]);
export async function POST(request: Request) {
  // prettier-ignore
  const auth = await requireAcademyOwner(request,{sameOrigin:true});
  if (auth.response) return auth.response;
  const key = request.headers.get("idempotency-key")?.trim() ?? "";
  if (!validAcademyIdempotencyKey(key))
    return apiError("ACADEMY_IDEMPOTENCY_KEY_REQUIRED", "A valid retry key is required.");
  try {
    const input = await readAcademyStudioJson<Input>(request);
    const title = academyText(input.title, 140),
      description = academyText(input.description, 1200),
      opportunityType = academyText(input.opportunityType, 60),
      placementKey = academyText(input.placementKey, 80).toLowerCase(),
      requestedChannelId = academyText(input.academyChannelId, 200),
      courseId = academyText(input.courseId, 200) || null;
    if (
      title.length < 4 ||
      description.length < 20 ||
      !/^[a-z0-9_-]{3,80}$/.test(placementKey) ||
      !types.has(opportunityType)
    )
      throw new AcademyStudioInputError(
        "ACADEMY_OPPORTUNITY_INVALID",
        "Enter a clear title, description, placement key and type.",
      );
    const db = getD1();
    let academyChannelId = requestedChannelId,
      scopeType = "subchannel",
      scopeRef = requestedChannelId;
    if (courseId) {
      const course = await db
        .prepare(
          `SELECT academy_channel_id AS academyChannelId FROM academy_courses WHERE organization_id='org_tngo' AND programme_id=? AND status<>'archived' LIMIT 1`,
        )
        .bind(courseId)
        .first<{ academyChannelId: string }>();
      if (!course)
        throw new AcademyStudioInputError(
          "ACADEMY_COURSE_NOT_FOUND",
          "Choose a current Academy course.",
          404,
        );
      academyChannelId = course.academyChannelId;
      scopeType = "course";
      scopeRef = courseId;
    } else {
      const channel = await db
        .prepare(
          `SELECT id,slug FROM channels WHERE organization_id='org_tngo' AND id=? AND channel_type='platform' AND slug IN ('firearms-101','skills-and-training','gunsmith','sport-shooting','advanced-skills') AND publishing_status='active' LIMIT 1`,
        )
        .bind(academyChannelId)
        .first<{ id: string; slug: string }>();
      if (!channel)
        throw new AcademyStudioInputError("ACADEMY_CHANNEL_INVALID", "Choose an Academy subject.");
      scopeType = "subchannel";
      scopeRef = channel.id;
    }
    const normalized = {
      title,
      description,
      opportunityType,
      placementKey,
      academyChannelId,
      courseId,
      status: "draft",
      scopeType,
      scopeRef,
    };
    const hash = await sha256Hex(JSON.stringify(normalized));
    const existing = await db
      .prepare(
        `SELECT id,title,status,version,create_request_sha256 AS requestHash FROM academy_marketing_opportunities WHERE organization_id='org_tngo' AND created_by=? AND create_idempotency_key=? LIMIT 1`,
      )
      .bind(auth.actor, key)
      .first<{ id: string; title: string; status: string; version: number; requestHash: string }>();
    if (existing) {
      if (existing.requestHash !== hash)
        throw new AcademyStudioInputError(
          "ACADEMY_IDEMPOTENCY_CONFLICT",
          "That retry key belongs to another opportunity.",
          409,
        );
      return Response.json(
        {
          opportunity: {
            id: existing.id,
            title: existing.title,
            status: existing.status,
            version: Number(existing.version),
          },
          replayed: true,
        },
        { headers: { "cache-control": "private, no-store" } },
      );
    }
    const id = `academy_opportunity_${crypto.randomUUID()}`,
      now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO academy_marketing_opportunities (id,organization_id,scope_type,scope_ref,academy_channel_id,course_id,module_id,lesson_episode_id,placement_key,opportunity_type,title,description,brand_channel_id,disclosure_label,status,automatic_activation,create_idempotency_key,create_request_sha256,created_by,updated_by,version,created_at,updated_at) VALUES (?,'org_tngo',?,?,?,?,NULL,NULL,?,?,?, ?,NULL,'sponsored','draft',0,?,?,?,?,1,?,?)`,
      )
      .bind(
        id,
        scopeType,
        scopeRef,
        academyChannelId,
        courseId,
        placementKey,
        opportunityType,
        title,
        description,
        key,
        hash,
        auth.actor,
        auth.actor,
        now,
        now,
      )
      .run();
    return Response.json(
      // prettier-ignore
      { opportunity: { id, title, status:"draft",version:1 }, activation:{automatic:false} },
      { status: 201, headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    const failureResponse = academyStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("academy.opportunities.post", reason, { request, status: failureResponse.status });
    return failureResponse;
  }
}
