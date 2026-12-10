import { requireStudioOwner } from "../../../../lib/server/studio";
import {
  getWatchFeaturedMediaId,
  setWatchFeaturedMediaId,
} from "../../../../lib/server/watch-curation";

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  const mediaId = await getWatchFeaturedMediaId();
  return Response.json({ mediaId }, { headers: { "cache-control": "private, no-store" } });
}

export async function PATCH(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  let body: { mediaId?: unknown };
  try {
    body = (await request.json()) as { mediaId?: unknown };
  } catch {
    return Response.json({ message: "Invalid JSON payload." }, { status: 400 });
  }
  const raw = body.mediaId;
  if (raw !== null && raw !== undefined && (typeof raw !== "string" || raw.length > 120)) {
    return Response.json({ message: "Invalid media selection." }, { status: 400 });
  }
  const mediaId = typeof raw === "string" && raw.trim() ? raw.trim() : null;
  await setWatchFeaturedMediaId(mediaId, auth.actor);
  return Response.json(
    { saved: true, mediaId },
    { headers: { "cache-control": "private, no-store" } },
  );
}
