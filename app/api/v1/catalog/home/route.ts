import { getD1 } from "../../../../../db";
import { requireViewer } from "../../../../../lib/server/request";

type CatalogRow = {
  episodeId: string;
  title: string;
  programmeTitle: string;
  synopsis: string;
  classification: string;
  disclosure: string;
  channelName: string;
  durationMs: number | null;
  positionMs: number | null;
  completed: number | null;
};

type CatalogItem = {
  id: string;
  title: string;
  programmeTitle: string;
  synopsis: string;
  channelName: string;
  kind: "episode";
  classification: string;
  disclosure: string;
  durationSeconds: number;
  resumePositionSeconds: number;
  completed: boolean;
  artwork: { landscapeUrl: string; portraitUrl: null };
};

export async function GET(request: Request) {
  const auth = await requireViewer(request);
  if (auth.response) return auth.response;

  const rows = await getD1()
    .prepare(
      `
      SELECT e.id AS episodeId, e.title, p.title AS programmeTitle,
             p.synopsis, p.classification, p.disclosure,
             c.name AS channelName, ma.duration_ms AS durationMs,
             pp.position_ms AS positionMs, pp.completed
      FROM episodes e
      JOIN programmes p ON p.id = e.programme_id
      JOIN channels c
        ON c.id = p.channel_id AND c.organization_id = e.organization_id
       AND c.publishing_status = 'active'
      JOIN content_revisions cr
        ON cr.id = e.published_revision_id AND cr.organization_id = e.organization_id
       AND cr.subject_type = 'episode' AND cr.subject_id = e.id
       AND cr.status = 'approved'
      JOIN media_bindings mb
        ON mb.episode_id = e.id AND mb.organization_id = e.organization_id
       AND mb.role = 'primary_video' AND mb.language = 'en' AND mb.ordinal = 0
      JOIN media_assets ma
        ON ma.id = mb.asset_id AND ma.organization_id = e.organization_id
       AND ma.status = 'ready'
      LEFT JOIN playback_progress pp
        ON pp.episode_id = e.id AND pp.account_user_id = ?
      WHERE e.status = 'published' AND p.status = 'published'
        AND p.organization_id = e.organization_id AND p.rights_confirmed = 1
      ORDER BY e.updated_at DESC, e.created_at DESC
    `,
    )
    .bind(auth.principal.accountUserId)
    .all<CatalogRow>();

  const origin = new URL(request.url).origin;
  const items: CatalogItem[] = rows.results.map((row: CatalogRow) => ({
    id: row.episodeId,
    title: row.title,
    programmeTitle: row.programmeTitle,
    synopsis: row.synopsis,
    channelName: row.channelName,
    kind: "episode" as const,
    classification: row.classification,
    disclosure: row.disclosure,
    durationSeconds: Math.max(0, Math.round((row.durationMs ?? 0) / 1000)),
    resumePositionSeconds: Math.max(0, Math.floor((row.positionMs ?? 0) / 1000)),
    completed: Boolean(row.completed),
    artwork: {
      landscapeUrl: `${origin}/branding/tngo-white.png`,
      portraitUrl: null,
    },
  }));

  const rails = [];
  const continueWatching = items.filter(
    (item: CatalogItem) => item.resumePositionSeconds > 0 && !item.completed,
  );
  if (continueWatching.length) {
    rails.push({ id: "continue-watching", title: "Continue Watching", items: continueWatching });
  }
  if (items.length) {
    rails.push({ id: "tngo-originals", title: "TNGO Originals", items });
  }

  return Response.json(
    { generatedAt: new Date().toISOString(), rails },
    { headers: { "cache-control": "private, no-store" } },
  );
}
