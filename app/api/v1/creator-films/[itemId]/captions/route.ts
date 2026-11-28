import { getPublicCreatorCaptions } from "../../../../../../lib/server/public-creator-film";
type Context = { params: Promise<{ itemId: string }> };
export async function GET(_request: Request, context: Context) {
  const captions = await getPublicCreatorCaptions((await context.params).itemId);
  return captions === null
    ? new Response(null, { status: 404, headers: { "cache-control": "no-store" } })
    : new Response(captions, {
        headers: {
          "content-type": "text/vtt; charset=utf-8",
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
          "content-security-policy": "default-src 'none'",
        },
      });
}
