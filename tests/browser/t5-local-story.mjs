// Local Mux test service. Probe the actual private source produced by the
// Story composer before returning asset dimensions to the application.
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
const run = promisify(execFile);

export function localStoryProvider(directory) {
  const clip = path.join(directory, "neutral.mp4");
  execFileSync("ffmpeg", [
    "-nostdin",
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=c=gray:s=1080x1920:r=15:d=4",
    "-c:v",
    "libx264",
    "-threads",
    "1",
    "-pix_fmt",
    "yuv420p",
    clip,
  ]);
  const assets = new Map();
  return {
    clip,
    bindings: {
      MUX_TOKEN_ID: "localSocialStory",
      MUX_TOKEN_SECRET: randomBytes(24).toString("hex"),
      TNGO_MEDIA_SOURCE_SIGNING_SECRET: randomBytes(32).toString("hex"),
    },
    async respond(request, fetchLocalSource) {
      const { pathname } = new URL(request.url);
      if (request.method === "POST" && pathname === "/video/v1/assets") {
        const payload = await request.json();
        const source = new URL(payload.inputs[0].url);
        assert.equal(source.origin, "https://tngo.tv");
        assert.match(source.pathname, /^\/api\/social\/story-source\//);
        assert.deepEqual(payload.playback_policies, ["signed"]);
        const id = "localAsset" + randomBytes(8).toString("hex");
        assets.set(id, source);
        return Response.json({ data: { id } });
      }
      const id = pathname.split("/").at(-1);
      if (request.method === "DELETE" && assets.delete(id))
        return new Response(null, { status: 204 });
      if (request.method === "GET" && assets.has(id)) {
        const response = await fetchLocalSource(assets.get(id).href);
        assert.ok(response.ok, "Local Mux could not retrieve the signed source");
        const file = path.join(directory, id + ".webm");
        await writeFile(file, Buffer.from(await response.arrayBuffer()));
        const { stdout } = await run("ffprobe", [
          "-v",
          "error",
          "-select_streams",
          "v:0",
          "-show_entries",
          "stream=width,height:frame=best_effort_timestamp_time",
          "-of",
          "json",
          file,
        ]);
        const {
          streams: [video],
          frames,
        } = JSON.parse(stdout);
        assert.equal(video.width * 16, video.height * 9);
        const duration =
          Number(frames.at(-1).best_effort_timestamp_time) -
          Number(frames[0].best_effort_timestamp_time);
        assert.ok(duration > 0 && Number.isFinite(duration));
        return Response.json({
          data: {
            id,
            status: "ready",
            duration,
            tracks: [{ type: "video", max_width: video.width, max_height: video.height }],
            playback_ids: [{ id: "localPlayback" + id, policy: "signed" }],
          },
        });
      }
      return new Response("Unknown fixture request", { status: 404 });
    },
  };
}
