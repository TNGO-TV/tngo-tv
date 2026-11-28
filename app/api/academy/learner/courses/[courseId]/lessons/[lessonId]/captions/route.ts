import { logError } from "../../../../../../../../../lib/server/log";
import { env } from "cloudflare:workers";
import {
  requireAcademyLearner,
  academyLearnerError,
  AcademyLearnerInputError,
} from "../../../../../../../../../lib/server/academy-learner";
import { authorizeD1Lesson } from "../../../../../../../../../lib/server/academy-d1";

import {
  muxSigningKey,
  signMuxPlaybackToken,
} from "../../../../../../../../../lib/server/mux-playback";
import { parseAcademyTranscript } from "../../../../../../../../../lib/domain/academy-transcript";
export async function GET(
  request: Request,
  context: { params: Promise<{ courseId: string; lessonId: string }> },
) {
  const auth = await requireAcademyLearner(request);
  if (auth.response) return auth.response;
  try {
    const { courseId, lessonId } = await context.params;
    const { lesson: raw } = await authorizeD1Lesson(
      courseId,
      lessonId,
      auth.principal.accountUserId,
    );
    const lesson = { muxAssetId: raw.mux_asset_id, muxPlaybackId: raw.mux_playback_id };
    const key = muxSigningKey();
    if (
      !lesson?.muxAssetId ||
      !lesson.muxPlaybackId ||
      !key ||
      !env.MUX_TOKEN_ID ||
      !env.MUX_TOKEN_SECRET
    )
      throw new AcademyLearnerInputError(
        "ACADEMY_CAPTIONS_UNAVAILABLE",
        "Captions unavailable.",
        503,
      );
    const assetResponse = await fetch(
      `https://api.mux.com/video/v1/assets/${encodeURIComponent(lesson.muxAssetId)}`,
      {
        headers: { authorization: `Basic ${btoa(`${env.MUX_TOKEN_ID}:${env.MUX_TOKEN_SECRET}`)}` },
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!assetResponse.ok) throw new Error("Captions unavailable");
    const asset = (await assetResponse.json()) as {
      data?: { tracks?: Array<{ id: string; type: string; status: string }> };
    };
    const track = asset.data?.tracks?.find(
      (item) => item.type === "text" && item.status === "ready" && /^[A-Za-z0-9]+$/.test(item.id),
    );
    if (!track)
      return Response.json({ cues: [] }, { headers: { "cache-control": "private, no-store" } });
    const token = await signMuxPlaybackToken(lesson.muxPlaybackId, key);
    const captions = await fetch(
      `https://stream.mux.com/${encodeURIComponent(lesson.muxPlaybackId)}/text/${track.id}.vtt?token=${encodeURIComponent(token)}`,
      { signal: AbortSignal.timeout(10000), redirect: "error" },
    );
    if (!captions.ok || Number(captions.headers.get("content-length")) > 2_000_000)
      throw new Error("Captions unavailable");
    const vtt = await captions.text();
    if (vtt.length > 2_000_000 || !vtt.startsWith("WEBVTT"))
      throw new Error("Captions unavailable");
    return new URL(request.url).searchParams.get("format") === "vtt"
      ? new Response(vtt, {
          headers: {
            "content-type": "text/vtt; charset=utf-8",
            "cache-control": "private, no-store",
          },
        })
      : Response.json(
          { cues: parseAcademyTranscript(vtt) },
          { headers: { "cache-control": "private, no-store" } },
        );
  } catch (error) {
    const failureResponse = academyLearnerError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("academy.learner-courses-lessons.captions-get", error, {
        request,
        status: failureResponse.status,
      });
    return failureResponse;
  }
}
