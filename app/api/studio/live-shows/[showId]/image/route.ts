import { saveShowPhoto, showPhoto } from "../../../../../../lib/server/live-shows";
import { privateJson, showReply } from "../../../../../../lib/server/live-shows-http";
import { boundedBody } from "../../../../../../lib/server/social-http";
import { requireStudioOwner } from "../../../../../../lib/server/studio";

type Context = { params: Promise<{ showId: string }> };

export async function GET(request: Request, context: Context) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  const { showId } = await context.params;
  return showReply(request, "studio.live-shows.image", async () => {
    const photo = await showPhoto(showId, true);
    if (!photo) return new Response("Not found", { status: 404 });
    return new Response(photo.body, {
      headers: { "content-type": "image/webp", "cache-control": "private, no-store" },
    });
  });
}

export async function PUT(request: Request, context: Context) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const { showId } = await context.params;
  return showReply(request, "studio.live-shows.photo", async () => {
    await saveShowPhoto(showId, await boundedBody(request, 16 * 1024 * 1024), auth.actor);
    return privateJson({ saved: true });
  });
}
