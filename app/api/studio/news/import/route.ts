import { prepareNewsPhoto, type NewsPhotoEnv } from "../../../../../lib/server/news-photo";
import { env } from "cloudflare:workers";
import { getD1 } from "../../../../../db";
import { requireStudioOwner } from "../../../../../lib/server/studio";
import { newsSyncStatus, syncNewsFromNotion } from "../../../../../lib/server/news-sync";
import { listNewsArticles } from "../../../../../lib/server/news";

export const dynamic = "force-dynamic";
type NewsEnv = NewsPhotoEnv & { NOTION_TOKEN?: string };

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  const settings = env as unknown as NewsEnv;
  const [status, articles] = await Promise.all([
    newsSyncStatus(getD1()),
    listNewsArticles({ limit: 20 }),
  ]);
  return Response.json(
    { configured: Boolean(settings.NOTION_TOKEN), mode: "live", status, articles },
    { headers: { "cache-control": "no-store" } },
  );
}

/** Import now: owner-only, imports Approved rows straight away. */
export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const settings = env as unknown as NewsEnv;
  if (!settings.NOTION_TOKEN)
    return Response.json(
      {
        error: "NOT_CONFIGURED",
        message: "The Notion connection (NOTION_TOKEN) is not set up on this site yet.",
      },
      { status: 503 },
    );
  const result = await syncNewsFromNotion({
    db: getD1(),
    token: settings.NOTION_TOKEN,
    minIntervalSeconds: 20,
    mode: "live",
    preparePhoto: (slug, bytes, focal) => prepareNewsPhoto(settings, slug, bytes, focal),
    storeImage: async (key, bytes, contentType) => {
      await settings.BUCKET.put(key, bytes, { httpMetadata: { contentType } });
    },
  });
  if (!result.ran)
    return Response.json(
      { error: "BUSY", message: "An import started moments ago. Try again in a few seconds." },
      { status: 409 },
    );
  return Response.json(result, {
    status: result.error ? 502 : 200,
    headers: { "cache-control": "no-store" },
  });
}
