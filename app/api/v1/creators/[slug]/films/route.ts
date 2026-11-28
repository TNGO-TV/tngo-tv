import { getPublicCreatorFilms } from "../../../../../../lib/server/public-creator-film";
import { getPublishedCreatorProfile } from "../../../../../../lib/server/creator-public-profiles";
export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  if (!(await getPublishedCreatorProfile(slug)))
    return Response.json(
      { error: "CREATOR_NOT_FOUND" },
      { status: 404, headers: { "cache-control": "no-store" } },
    );
  return Response.json(
    { items: await getPublicCreatorFilms(slug) },
    { headers: { "cache-control": "no-store" } },
  );
}
