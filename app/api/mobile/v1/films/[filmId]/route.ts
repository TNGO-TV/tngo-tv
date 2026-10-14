import { loadMobileFilm } from "../../../../../../lib/server/mobile-catalogue";
import { apiError } from "../../../../../../lib/server/request";

const headers = { "cache-control": "no-store", "referrer-policy": "no-referrer" };

export async function GET(_request: Request, context: { params: Promise<{ filmId: string }> }) {
  const { filmId } = await context.params;
  try {
    const film = await loadMobileFilm(filmId);
    if (!film) return apiError("MOBILE_FILM_NOT_FOUND", "This film is not available.", 404);
    return Response.json(film, { headers });
  } catch {
    return apiError("MOBILE_FILM_UNAVAILABLE", "This film is temporarily unavailable.", 503);
  }
}
