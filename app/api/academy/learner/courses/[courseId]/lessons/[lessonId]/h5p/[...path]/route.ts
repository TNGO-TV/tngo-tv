import { logError } from "../../../../../../../../../../lib/server/log";
import { env } from "cloudflare:workers";
import {
  requireAcademyLearner,
  academyLearnerError,
  readAcademyLearnerJson,
} from "../../../../../../../../../../lib/server/academy-learner";
import {
  learnerH5pSnapshot,
  submitH5pAnswers,
} from "../../../../../../../../../../lib/server/academy-h5p-learner";
import {
  h5pQuestions,
  withVideoSubmitScreen,
} from "../../../../../../../../../../lib/server/academy-h5p-assessment";
import { h5pAssetResponse } from "../../../../../../../../../../lib/server/academy-h5p-assets";
import { h5pFilePath } from "../../../../../../../../../../lib/server/academy-h5p-content-storage";
import {
  muxSigningKey,
  signMuxPlaybackToken,
  muxSignedHlsUrl,
} from "../../../../../../../../../../lib/server/mux-playback";
type Context = { params: Promise<{ courseId: string; lessonId: string; path: string[] }> };
const json = (data: unknown) =>
  Response.json(data, { headers: { "cache-control": "private, no-store" } });
async function handle(request: Request, context: Context) {
  const auth = await requireAcademyLearner(request, { sameOrigin: request.method === "POST" });
  if (auth.response) return auth.response;
  try {
    const { courseId, lessonId, path } = await context.params;
    if (request.method === "POST") {
      if (path.join("/") !== "results") return new Response(null, { status: 404 });
      return json(
        await submitH5pAnswers(
          env.BUCKET,
          courseId,
          lessonId,
          auth.principal.accountUserId,
          await readAcademyLearnerJson(request, 65536),
        ),
      );
    }
    const { publication, snapshot, lesson } = await learnerH5pSnapshot(
      env.BUCKET,
      courseId,
      lessonId,
      auth.principal.accountUserId,
    );
    const action = path.join("/");
    const base = `/api/academy/learner/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(lessonId)}/h5p`;
    if (action === "h5p.json") return json(snapshot.metadata);
    if (action === "content/content.json") {
      const parameters = structuredClone(snapshot.parameters);
      if (snapshot.video) {
        const key = muxSigningKey();
        if (!key) return new Response(null, { status: 503 });
        const signed = muxSignedHlsUrl(
          snapshot.video.playbackId,
          await signMuxPlaybackToken(snapshot.video.playbackId, key),
        );
        const replace = (value: unknown): unknown =>
          typeof value === "string" && value === `https://tngo.tv/api/academy/h5p-video/${lessonId}`
            ? signed
            : Array.isArray(value)
              ? value.map(replace)
              : value && typeof value === "object"
                ? Object.fromEntries(
                    Object.entries(value).map(([key, item]) => [key, replace(item)]),
                  )
                : value;
        return json(replace(withVideoSubmitScreen(parameters, lesson.duration_seconds)));
      }
      return json(parameters);
    }
    if (path[0] === "libraries") return await h5pAssetResponse(request, env.BUCKET, action);
    if (path[0] === "content") {
      const file = path.slice(1).join("/");
      h5pFilePath(file);
      // Only reviewed files can be delivered. Draft paths and traversal never
      // reach this namespace; entitlement is checked on every request.
      const object = await env.BUCKET.get(publication.object_prefix + "files/" + file);
      if (!object || object.size > 16 * 1024 * 1024) return new Response(null, { status: 404 });
      const extension = file.split(".").at(-1)?.toLowerCase();
      const mime =
        extension === "png"
          ? "image/png"
          : ["jpg", "jpeg"].includes(extension ?? "")
            ? "image/jpeg"
            : extension === "webp"
              ? "image/webp"
              : null;
      if (!mime) return new Response(null, { status: 404 });
      return new Response(object.body, {
        headers: {
          "content-type": mime,
          "cache-control": "private, no-store",
          "x-content-type-options": "nosniff",
        },
      });
    }
    if (action === "player")
      return new Response(
        `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Lesson | TNGO</title><link rel="icon" type="image/svg+xml" href="/favicon.svg"><link rel="stylesheet" href="/tngo-h5p/theme.css"><script src="/tngo-h5p/standalone/main.bundle.js"></script><script src="/tngo-h5p/hls.min.js"></script><script src="/tngo-h5p/video.js"></script></head><body><main id="lesson" data-base="${base}" data-publication="${publication.id}" data-display-video="${Boolean(snapshot.video) && h5pQuestions(snapshot.parameters).length === 0}"></main><p id="lesson-status" role="status"></p><script src="/tngo-h5p/player.js"></script></body></html>`,
        {
          headers: {
            "content-type": "text/html; charset=utf-8",
            "cache-control": "private, no-store",
          },
        },
      );
    return new Response(null, { status: 404 });
  } catch (error) {
    const response = academyLearnerError(error);
    if (
      response.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && error.name === "AbortError")
    )
      logError("academy.h5p.player", error, { request, status: response.status });
    const { path } = await context.params;
    if (request.method !== "GET" || path.join("/") !== "player") return response;
    // The player is a framed document: show its message as a page, not as raw JSON.
    const { message } = (await response
      .clone()
      .json()
      .catch(() => ({ message: "" }))) as { message?: string };
    const text = (message || "Lesson unavailable.").replace(
      /[&<>"']/g,
      (character) => `&#${character.charCodeAt(0)};`,
    );
    return new Response(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Lesson | TNGO</title><style>html,body{margin:0;height:100%;background:#050605;color:#f5f6f1;font:500 16px/1.5 "Plus Jakarta Sans",system-ui,sans-serif}body{display:grid;place-items:center;text-align:center;padding:24px;box-sizing:border-box}</style></head><body><p role="status">${text}</p></body></html>`,
      {
        status: response.status,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "private, no-store",
          "x-content-type-options": "nosniff",
          "content-security-policy":
            "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'",
        },
      },
    );
  }
}
export const GET = handle;
export const HEAD = handle;
export const POST = handle;
