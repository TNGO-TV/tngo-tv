import { briefCopy } from "../../../../../../lib/server/brief-copy";
import { liveShow, recordedShow } from "../../../../../../lib/server/live-shows";
import { showReply } from "../../../../../../lib/server/live-shows-http";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ showId: string }> };

/** The show on air: what the host is showing, what is left, and the chat. Afterwards, its recording
 * and the products that were in it. */
export async function GET(request: Request, context: Context) {
  const { showId } = await context.params;
  return showReply(request, "live-shopping.show", () =>
    briefCopy(request, 3, async () => {
      const show = await liveShow();
      return show?.id === showId
        ? { live: show }
        : { live: null, past: await recordedShow(showId) };
    }),
  );
}
