import { logError } from "../../../../../../lib/server/log";
import { getD1 } from "../../../../../../db";
import { env } from "cloudflare:workers";
import { createStudioMediaAnalytics } from "../../../../../../lib/server/studio-media-analytics";
import {
  BrandStudioInputError,
  brandStudioError,
  readBoundedJson,
  requireBrandChannel,
} from "../../../../../../lib/server/brand-studio";
type Context = { params: Promise<{ slug: string }> };
type Item = {
  id: string;
  title: string;
  label: string;
  kind: "film" | "story" | "flare";
  version: number;
  status: string;
  featured: number;
  views: number | null;
};
export async function GET(request: Request, context: Context) {
  const { slug } = await context.params;
  const auth = await requireBrandChannel(request, slug);
  if (auth.response) return auth.response;
  const rows = await getD1()
    .prepare(
      `SELECT media.id,COALESCE(media.studio_title,media.title) AS title,COALESCE(media.studio_label,'') AS label,
    CASE WHEN media.orientation='portrait' THEN 'story' ELSE 'film' END AS kind,media.management_version AS version,
    media.release_status AS status,CASE WHEN channel.featured_media_id=media.id THEN 1 ELSE 0 END AS featured,NULL AS views
    FROM official_channel_media media JOIN channels channel ON channel.id=media.channel_id AND channel.organization_id=media.organization_id
    WHERE media.organization_id=? AND media.channel_id=? AND media.media_kind='video' AND media.inclusion_status<>'excluded'
    UNION ALL SELECT id,body,image_alt,'flare',management_version,status,0,NULL FROM brand_flares
    WHERE organization_id=? AND channel_id=? AND removed_at IS NULL
    ORDER BY kind,id LIMIT 200`,
    )
    .bind(
      auth.principal.organizationId,
      auth.channel.id,
      auth.principal.organizationId,
      auth.channel.id,
    )
    .all<Item>();
  const orders = await getD1()
    .prepare(
      `SELECT id,sort_order AS position FROM official_channel_media WHERE organization_id=? AND channel_id=?
    UNION ALL SELECT id,sort_order FROM brand_flares WHERE organization_id=? AND channel_id=?`,
    )
    .bind(
      auth.principal.organizationId,
      auth.channel.id,
      auth.principal.organizationId,
      auth.channel.id,
    )
    .all<{ id: string; position: number }>();
  const order = new Map(orders.results.map((row) => [row.id, row.position]));
  const settings = env as unknown as {
    POSTHOG_PROJECT_ID?: string;
    POSTHOG_PERSONAL_API_KEY?: string;
  };
  const analytics = await createStudioMediaAnalytics({
    projectId: settings.POSTHOG_PROJECT_ID,
    personalApiKey: settings.POSTHOG_PERSONAL_API_KEY,
  }).views(
    auth.channel.slug,
    rows.results.filter((item) => item.kind !== "flare").map((item) => item.id),
  );
  const items = rows.results.map((item) => ({
    ...item,
    views:
      item.kind === "flare" || !analytics.available ? null : (analytics.counts.get(item.id) ?? 0),
  }));
  return Response.json(
    {
      items: items.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)),
      analyticsAvailable: analytics.available,
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
export async function PATCH(request: Request, context: Context) {
  const { slug } = await context.params;
  const auth = await requireBrandChannel(request, slug, "brand_admin", { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const body = await readBoundedJson<{
      action?: string;
      id?: string;
      version?: number;
      title?: string;
      label?: string;
      kind?: string;
      ids?: unknown;
    }>(request);
    const db = getD1();
    const scope = [auth.principal.organizationId, auth.channel.id];
    const now = new Date().toISOString();
    if (body.action === "reorder") {
      if (
        !["film", "story", "flare"].includes(body.kind ?? "") ||
        !Array.isArray(body.ids) ||
        body.ids.length > 200 ||
        body.ids.some((id) => typeof id !== "string") ||
        new Set(body.ids).size !== body.ids.length
      )
        throw new BrandStudioInputError("ORDER_INVALID", "Choose a row order.");
      const ids = body.ids as string[];
      const table = body.kind === "flare" ? "brand_flares" : "official_channel_media";
      const filter =
        body.kind === "flare"
          ? "removed_at IS NULL"
          : `media_kind='video' AND inclusion_status<>'excluded' AND ${body.kind === "story" ? "orientation='portrait'" : "orientation<>'portrait'"}`;
      const current = await db
        .prepare(`SELECT id FROM ${table} WHERE organization_id=? AND channel_id=? AND ${filter}`)
        .bind(...scope)
        .all<{ id: string }>();
      if (
        current.results.length !== ids.length ||
        current.results.some((item) => !ids.includes(item.id))
      )
        throw new BrandStudioInputError("ORDER_CONFLICT", "Media changed. Refresh this row.", 409);
      if (ids.length)
        await db.batch(
          ids.map((id, index) =>
            db
              .prepare(
                `UPDATE ${table} SET sort_order=?,management_version=management_version+1 WHERE id=? AND organization_id=? AND channel_id=? AND ${filter}`,
              )
              .bind(index, id, ...scope),
          ),
        );
      return Response.json({ saved: true }, { headers: { "cache-control": "private, no-store" } });
    }
    if (
      typeof body.id !== "string" ||
      !Number.isSafeInteger(body.version) ||
      Number(body.version) < 1
    )
      throw new BrandStudioInputError("MEDIA_VERSION_REQUIRED", "Refresh this media.", 409);
    const flare = body.id.startsWith("flare_");
    let result;
    if (body.action === "save") {
      const title = typeof body.title === "string" ? body.title.trim() : "";
      const label = typeof body.label === "string" ? body.label.trim() : "";
      if (
        !title ||
        title.length > 160 ||
        label.length > 160 ||
        /[\r\n\x00-\x1f]/.test(title + label)
      )
        throw new BrandStudioInputError("MEDIA_TEXT_INVALID", "Use a short title and label.");
      result = flare
        ? await db
            .prepare(
              "UPDATE brand_flares SET body=?,image_alt=?,management_version=management_version+1 WHERE id=? AND organization_id=? AND channel_id=? AND management_version=? AND removed_at IS NULL",
            )
            .bind(title, label || title, body.id, ...scope, body.version)
            .run()
        : await db
            .prepare(
              "UPDATE official_channel_media SET studio_title=?,studio_label=?,management_version=management_version+1,updated_at=? WHERE id=? AND organization_id=? AND channel_id=? AND management_version=? AND inclusion_status<>'excluded'",
            )
            .bind(title, label, now, body.id, ...scope, body.version)
            .run();
    } else if (body.action === "unpublish" || body.action === "delete") {
      result = flare
        ? await db
            .prepare(
              "UPDATE brand_flares SET status='removed',removed_at=?,management_version=management_version+1 WHERE id=? AND organization_id=? AND channel_id=? AND management_version=?",
            )
            .bind(now, body.id, ...scope, body.version)
            .run()
        : await db
            .prepare(
              `UPDATE official_channel_media SET inclusion_status=?,release_status='draft_only',public_approved_at=NULL,public_approved_by=NULL,release_version=release_version+1,management_version=management_version+1,updated_at=?
          WHERE id=? AND organization_id=? AND channel_id=? AND management_version=?`,
            )
            .bind(
              body.action === "delete" ? "excluded" : "included_private",
              now,
              body.id,
              ...scope,
              body.version,
            )
            .run();
    } else if (body.action === "feature" && !flare) {
      result = await db
        .prepare(
          `UPDATE channels SET featured_media_id=?,version=version+1,updated_at=? WHERE organization_id=? AND id=? AND EXISTS(SELECT 1 FROM official_channel_media media
        WHERE media.id=? AND media.organization_id=channels.organization_id AND media.channel_id=channels.id AND media.management_version=? AND media.media_kind='video'
        AND media.orientation='landscape' AND media.inclusion_status='included_public' AND media.release_status='public_preview')`,
        )
        .bind(body.id, now, ...scope, body.id, body.version)
        .run();
    } else throw new BrandStudioInputError("MEDIA_ACTION_INVALID", "Choose a media action.");
    if (!result.meta.changes)
      throw new BrandStudioInputError("MEDIA_CONFLICT", "Media changed. Refresh.", 409);
    return Response.json({ saved: true }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    const failureResponse = brandStudioError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.media-management.patch", error, { request, status: failureResponse.status });
    return failureResponse;
  }
}
