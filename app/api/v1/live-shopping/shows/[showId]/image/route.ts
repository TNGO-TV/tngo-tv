import { showPhoto } from "../../../../../../../lib/server/live-shows";
import { showReply } from "../../../../../../../lib/server/live-shows-http";

type Context = { params: Promise<{ showId: string }> };

export async function GET(request: Request, context: Context) {
  const { showId } = await context.params;
  return showReply(request, "live-shopping.image", async () => {
    const photo = await showPhoto(showId);
    if (!photo) return new Response("Not found", { status: 404 });
    return new Response(photo.body, {
      headers: {
        "content-type": "image/webp",
        "cache-control": "public, max-age=86400",
        "x-content-type-options": "nosniff",
      },
    });
  });
}
