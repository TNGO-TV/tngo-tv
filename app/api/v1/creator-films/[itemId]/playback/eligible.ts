import { getPublicCreatorPlayback as publishedFilm } from "../../../../../../lib/server/public-creator-film";
import { visitorPlaybackResponse } from "../../../../../../lib/server/public-visitor";

export async function getPublicCreatorPlayback(itemId: string, request: Request) {
  return (await visitorPlaybackResponse(request)) ?? publishedFilm(itemId);
}
