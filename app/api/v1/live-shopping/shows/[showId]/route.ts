import { briefCopy } from "../../../../../../lib/server/brief-copy";
import { liveShow } from "../../../../../../lib/server/live-shows";
import { showReply } from "../../../../../../lib/server/live-shows-http";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ showId: string }> };

/** The show on air: what the host is showing, what is left, and the chat. */
export async function GET(request: Request, context: Context) {
  const { showId } = await context.params;
  return showReply(request, "live-shopping.show", () =>
    briefCopy(request, 3, async () => {
      const show = await liveShow();
      return { live: show?.id === showId ? show : null };
    }),
  );
}
