import { publicBroadcast } from "../../../lib/server/live-shopping";
import { logError } from "../../../lib/server/log";
import { tngoPlayerSource } from "../../../lib/domain/tngo-player";
import { createBroadcastRoom, roomUrl } from "../broadcast";
import { scheduledBroadcast } from "../selection";
export const dynamic = "force-dynamic";
const headers = {
  "cache-control": "private, no-store",
  "content-type": "application/x-ndjson",
  "x-content-type-options": "nosniff",
};

// Keep the external socket server-side. Only public playback fields cross the origin boundary.
export async function GET(request: Request) {
  try {
    const show = await scheduledBroadcast();
    if (!show || new URL(request.url).searchParams.get("show_id") !== show.id)
      return new Response(null, { status: 204, headers });
    const room = await publicBroadcast(show.id);
    if (!room) return new Response(null, { status: 204, headers });
    const handshake = new AbortController();
    const deadline = setTimeout(() => handshake.abort(), 4000);
    const upstream = await fetch(roomUrl(room).replace(/^wss:/, "https:"), {
      headers: { Upgrade: "websocket" },
      redirect: "manual",
      credentials: "omit",
      signal: handshake.signal,
    }).finally(() => clearTimeout(deadline));
    const socket = upstream.webSocket;
    if (!socket || upstream.status !== 101) return new Response(null, { status: 503, headers });
    const encoder = new TextEncoder();
    let cleanup = () => {};
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        let done = false;
        let stop = () => {};
        const finish = () => {
          if (done) return;
          done = true;
          clearInterval(check);
          request.signal.removeEventListener("abort", finish);
          stop();
          if (!cancelled) controller.close();
        };
        const check = setInterval(async () => {
          try {
            if ((await scheduledBroadcast())?.id !== show.id) finish();
          } catch (error) {
            logError("broadcast.schedule", error, { request });
            finish();
          }
        }, 30000);
        const source = createBroadcastRoom(room, () => socket, finish);
        stop = source.subscribe(() => {
          const live = source.getSnapshot();
          if (!live || !tngoPlayerSource(live.stream_hls) || !controller.desiredSize) {
            finish();
            return;
          }
          controller.enqueue(encoder.encode(JSON.stringify(live) + "\n"));
        });
        cleanup = finish;
        request.signal.addEventListener("abort", finish, { once: true });
        socket.accept();
        if (request.signal.aborted) finish();
      },
      cancel() {
        cancelled = true;
        cleanup();
      },
    });
    return new Response(stream, { headers });
  } catch (error) {
    logError("broadcast.room", error, { request, status: 503 });
    return new Response(null, { status: 503, headers });
  }
}
