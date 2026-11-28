import { logError } from "../../../../../lib/server/log";
import { env } from "cloudflare:workers";
import {
  requireAcademyStudio,
  academyStudioError,
  readAcademyStudioJson,
  AcademyStudioInputError,
} from "../../../../../lib/server/academy-studio";
import { studioCourse, finishStudioVideoUpload } from "../../../../../lib/server/academy-d1-studio";
import { sha256Hex } from "../../../../../lib/server/crypto";
async function mux(path: string, body?: object) {
  if (!env.MUX_TOKEN_ID || !env.MUX_TOKEN_SECRET)
    throw new AcademyStudioInputError(
      "ACADEMY_UPLOAD_UNAVAILABLE",
      "Video upload unavailable.",
      503,
    );
  const response = await fetch(`https://api.mux.com/video/v1/${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      authorization: `Basic ${btoa(`${env.MUX_TOKEN_ID}:${env.MUX_TOKEN_SECRET}`)}`,
      "content-type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw new AcademyStudioInputError(
      "ACADEMY_UPLOAD_UNAVAILABLE",
      "Video upload unavailable.",
      503,
    );
  return response.json() as Promise<{
    data: {
      id: string;
      url?: string;
      asset_id?: string;
      status?: string;
      duration?: number;
      aspect_ratio?: string;
      passthrough?: string;
      playback_ids?: Array<{ id: string; policy: string }>;
    };
  }>;
}
export async function POST(request: Request) {
  const auth = await requireAcademyStudio(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    if (
      !auth.principal.isOwner &&
      !auth.principal.channels.some(
        (channel) =>
          channel.channelType === "instructor" &&
          ["brand_admin", "brand_editor"].includes(channel.role),
      )
    )
      throw new AcademyStudioInputError("FORBIDDEN", "Instructor access required.", 403);
    const channelId = new URL(request.url).searchParams.get("course") ?? "";
    const course = await studioCourse(auth.principal, channelId);
    const body = await readAcademyStudioJson<{
      lessonId?: string;
      uploadId?: string;
      asIntro?: boolean;
    }>(request, 4096);
    const lesson = course.lessons.find(
      (item) => item.id === body.lessonId && item.slide_category === "video" && !item.is_category,
    );
    if (!lesson)
      throw new AcademyStudioInputError("ACADEMY_LESSON_INVALID", "Select a video lesson.", 400);
    const asIntro = body.asIntro !== false;
    const passthrough = `academy-${asIntro ? "intro" : "lesson"}:${channelId}:${lesson.id}:${await sha256Hex(auth.principal.accountUserId)}`;
    if (!body.uploadId) {
      const result = await mux("uploads", {
        cors_origin: new URL(request.url).origin,
        new_asset_settings: { playback_policies: ["signed"], passthrough, video_quality: "basic" },
      });
      if (!result.data.url) throw new Error("Upload unavailable");
      return Response.json(
        { id: result.data.id, url: result.data.url },
        { headers: { "cache-control": "private, no-store" } },
      );
    }
    if (!/^[A-Za-z0-9]{10,100}$/.test(body.uploadId))
      throw new AcademyStudioInputError("ACADEMY_UPLOAD_INVALID", "Invalid upload.", 400);
    const upload = await mux(`uploads/${encodeURIComponent(body.uploadId)}`);
    if (!upload.data.asset_id)
      return Response.json({ ready: false }, { headers: { "cache-control": "private, no-store" } });
    const asset = await mux(`assets/${encodeURIComponent(upload.data.asset_id)}`);
    if (asset.data.passthrough !== passthrough)
      throw new AcademyStudioInputError("FORBIDDEN", "Upload access required.", 403);
    if (asset.data.status !== "ready")
      return Response.json({ ready: false }, { headers: { "cache-control": "private, no-store" } });
    const duration = asset.data.duration;
    const playback = asset.data.playback_ids?.find((item) => item.policy === "signed");
    if (
      typeof duration !== "number" ||
      !Number.isFinite(duration) ||
      duration <= 0 ||
      ((asIntro || lesson.tags.includes("intro")) && duration > 120) ||
      asset.data.aspect_ratio !== "16:9" ||
      !playback
    )
      throw new AcademyStudioInputError(
        "ACADEMY_INTRO_INVALID",
        "Use a 16:9 video. Intro limit is 2:00.",
        400,
      );
    await finishStudioVideoUpload(
      channelId,
      course.version,
      lesson.id,
      { duration, id: asset.data.id, playbackId: playback.id },
      asIntro,
    );
    return Response.json({ ready: true }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    const failureResponse = academyStudioError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("academy.workspace.upload-post", error, { request, status: failureResponse.status });
    return failureResponse;
  }
}
