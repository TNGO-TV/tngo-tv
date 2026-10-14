import { GET as officialPlayback } from "../../../../../v1/official-channel-media/[itemId]/playback/route";
import { apiError } from "../../../../../../../lib/server/request";

/** Signed playback stays on the existing official-film route. Rights checks are not copied here. */
export async function GET(request: Request, context: { params: Promise<{ filmId: string }> }) {
  const { filmId } = await context.params;
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(filmId)) {
    return apiError("MOBILE_FILM_NOT_FOUND", "This film is not available.", 404);
  }
  return officialPlayback(request, { params: Promise.resolve({ itemId: filmId }) });
}
