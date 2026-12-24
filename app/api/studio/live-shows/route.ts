import { readBoundedJson } from "../../../../lib/server/brand-studio";
import { saveShow, studioShows } from "../../../../lib/server/live-shows";
import { privateJson, showReply } from "../../../../lib/server/live-shows-http";
import { requireStudioOwner } from "../../../../lib/server/studio";

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  return showReply(request, "studio.live-shows.list", async () => privateJson(await studioShows()));
}

export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  return showReply(request, "studio.live-shows.save", async () =>
    privateJson(await saveShow(await readBoundedJson(request), auth.actor)),
  );
}
