import { logError } from "../../../../../../lib/server/log";
import { loadMobileFilm } from "../../../../../../lib/server/mobile-catalogue";
import { apiError } from "../../../../../../lib/server/request";

const headers = { "cache-control": "no-store", "referrer-policy": "no-referrer" };

export async function GET(request: Request, context: { params: Promise<{ filmId: string }> }) {
  const { filmId } = await context.params;
  try {
    const film = await loadMobileFilm(filmId);
    if (!film) return apiError("MOBILE_FILM_NOT_FOUND", "This film is not available.", 404);
    return Response.json(film, { headers });
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    if (
      !request?.signal?.aborted &&
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.mobile.film", error, { request, status: 503 });
    }

    return apiError("MOBILE_FILM_UNAVAILABLE", "This film is temporarily unavailable.", 503);
  }
}
