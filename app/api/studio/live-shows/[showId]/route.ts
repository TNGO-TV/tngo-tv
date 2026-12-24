import { readBoundedJson } from "../../../../../lib/server/brand-studio";
import { changeShow } from "../../../../../lib/server/live-shows";
import { privateJson, showReply } from "../../../../../lib/server/live-shows-http";
import { requireStudioOwner } from "../../../../../lib/server/studio";

type Context = { params: Promise<{ showId: string }> };

export async function POST(request: Request, context: Context) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const { showId } = await context.params;
  return showReply(request, "studio.live-shows.change", async () => {
    await changeShow(showId, await readBoundedJson(request), auth.actor);
    return privateJson({ saved: true });
  });
}
