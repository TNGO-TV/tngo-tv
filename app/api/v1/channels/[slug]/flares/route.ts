import { logError } from "../../../../../../lib/server/log";
import { issueFlareVisitor, listPublicFlares } from "../../../../../../lib/server/brand-flares";

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return Response.json(
      { message: "Choose a valid channel." },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }
  try {
    const id = new URL(request.url).searchParams.get("id") ?? undefined;
    const items = await listPublicFlares(slug, { id });
    const headers = new Headers({ "cache-control": "no-store" });
    const visitor = await issueFlareVisitor(request);
    if (visitor.setCookie) headers.append("set-cookie", visitor.setCookie);
    return Response.json({ items }, { headers });
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    if (
      !request?.signal?.aborted &&
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.flares.list", error, { request, status: 503 });
    }

    return Response.json(
      { message: "Flares are unavailable right now." },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}
