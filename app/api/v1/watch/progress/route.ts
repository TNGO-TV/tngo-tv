import { requireViewer } from "../../../../../lib/server/request";
import { sha256Hex } from "../../../../../lib/server/crypto";
import { socialJson, socialReply } from "../../../../../lib/server/social-http";
import { readWatchProgress, saveWatchProgress } from "../../../../../lib/server/watch-progress";
import { SocialError, opaqueId } from "../../../../../lib/domain/social";
async function route(request: Request) {
  const auth = await requireViewer(request);
  if (auth.response) return auth.response;
  return socialReply(async () => {
    const viewer = await sha256Hex(`watch\n${auth.principal.accountUserId}`),
      value = new URL(request.url).searchParams.get("film"),
      film = value ? opaqueId(value) : undefined;
    if (request.method === "GET") return readWatchProgress(viewer, film);
    if (!film) throw new SocialError("INVALID_FILM");
    return saveWatchProgress(viewer, film, await socialJson(request));
  });
}
export const GET = route;
export const PUT = route;
