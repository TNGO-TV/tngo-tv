import { logError } from "../../../../lib/server/log";
import { getD1 } from "../../../../db";
import { requireStudioOwner } from "../../../../lib/server/studio";
import { brandStudioError, BrandStudioInputError } from "../../../../lib/server/brand-studio";
export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  try {
    const after = new URL(request.url).searchParams.get("after") ?? "";
    if (after.length > 128 || (after && !/^[A-Za-z0-9_-]+$/.test(after)))
      throw new BrandStudioInputError("CAPABILITY_CURSOR_INVALID", "Invalid page cursor.", 400);
    const rows = await getD1()
      .prepare(
        `SELECT c.id,c.slug,c.name,COALESCE(b.plan,'standard') AS plan,
      COALESCE(b.version,0) AS version FROM channels c
      JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id
      LEFT JOIN brand_capabilities b ON b.channel_id=c.id AND b.organization_id=c.organization_id
      WHERE c.organization_id='org_tngo' AND c.channel_type='manufacturer' AND w.status='active'
      AND c.id>? ORDER BY c.id LIMIT 101`,
      )
      .bind(after)
      .all<{
        id: string;
        slug: string;
        name: string;
        plan: "standard" | "premium";
        version: number;
      }>();
    const channels = rows.results.slice(0, 100);
    return Response.json(
      {
        channels,
        nextAfterId: rows.results.length > 100 ? channels[channels.length - 1].id : null,
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    const failureResponse = brandStudioError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.brand-capabilities.get", error, { request, status: failureResponse.status });
    return failureResponse;
  }
}
