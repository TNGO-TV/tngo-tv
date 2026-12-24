import { showManifest } from "../../../../../../../lib/server/live-shows";
import { privateJson, showReply } from "../../../../../../../lib/server/live-shows-http";

type Context = { params: Promise<{ showId: string }> };

/** Everyone may watch the shopping channel, so a show is not counted as a free film. */
export async function GET(request: Request, context: Context) {
  const { showId } = await context.params;
  return showReply(request, "live-shopping.playback", async () =>
    privateJson({ kind: "stream_hls", manifestUrl: await showManifest(showId) }),
  );
}
