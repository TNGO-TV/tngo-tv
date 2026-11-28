import { getPublicCreatorPlayback as publishedFilm } from "../../../../../../lib/server/public-creator-film";
import { visitorPlaybackResponse } from "../../../../../../lib/server/public-visitor";

export async function getPublicCreatorPlayback(itemId: string) {
  return (await visitorPlaybackResponse()) ?? publishedFilm(itemId);
}
