import { accountSubjectScope } from "../../../../../lib/domain/account-scope";
import { publicCatalogURL } from "../../../../../lib/server/edge-cache";
import { getD1 } from "../../../../../db";
import { requireViewer } from "../../../../../lib/server/request";

const DEFAULT_CATALOG_LIMIT = 24;
const MAX_CATALOG_LIMIT = 50;
const RESUME_WINDOW_LIMIT = 12;
const CURSOR_VERSION = 1;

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
  updatedAt: string;
  createdAt: string;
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

type CatalogCursorKey = [string, string, string];

const privateHeaders = { "cache-control": "private, no-store", vary: "Cookie, Authorization" };

function writeCatalogCursor(scope: string, key: CatalogCursorKey): string {
  const bytes = new TextEncoder().encode(JSON.stringify([CURSOR_VERSION, scope, key, "keyset"]));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function readCatalogCursor(
  value: string | null,
  scope: string,
  legacyScope: string,
): { ok: true; key: CatalogCursorKey | null } | { ok: false } {
  if (!value) return { ok: true, key: null };
  if (value.length > 4096 || !/^[A-Za-z0-9_-]+$/.test(value)) return { ok: false };
  try {
    const body = JSON.parse(
      new TextDecoder().decode(
        Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), (c) =>
          c.charCodeAt(0),
        ),
      ),
    );
    if (
      !Array.isArray(body) ||
      body.length !== 4 ||
      body[0] !== CURSOR_VERSION ||
      (body[1] !== scope && body[1] !== legacyScope) ||
      !Array.isArray(body[2]) ||
      body[2].length !== 3 ||
      body[3] !== "keyset" ||
      body[2].some(
        (part: unknown) => typeof part !== "string" || part.length > 512 || part.includes("\0"),
      )
    ) {
      return { ok: false };
    }
    return { ok: true, key: body[2] as CatalogCursorKey };
  } catch {
    return { ok: false };
  }
}

const publishedCatalogFrom = `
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
`;

const publishedCatalogSelect = `
  SELECT e.id AS episodeId, e.title, p.title AS programmeTitle,
         p.synopsis, p.classification, p.disclosure,
         c.name AS channelName, ma.duration_ms AS durationMs,
         pp.position_ms AS positionMs, pp.completed,
         e.updated_at AS updatedAt, e.created_at AS createdAt
`;

function toCatalogItem(row: CatalogRow, origin: string): CatalogItem {
  return {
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
  };
}

export async function GET(request: Request) {
  const auth = await requireViewer(request);
  if (auth.response) {
    const page = auth.response.status === 401 ? publicCatalogURL(request) : null;
    if (!page) {
      const headers = new Headers(auth.response.headers);
      headers.set("cache-control", privateHeaders["cache-control"]);
      headers.append("vary", privateHeaders.vary);
      return new Response(auth.response.body, { status: auth.response.status, headers });
    }
    // Public metadata only. No progress join, user identifiers or viewer cursors.
    const limit = Number(page.searchParams.get("limit") ?? DEFAULT_CATALOG_LIMIT);
    const offset = Number(page.searchParams.get("cursor")?.slice(7) ?? 0);
    const { results } = await getD1()
      .prepare(
        `
    SELECT e.id AS episodeId, e.title, p.title AS programmeTitle,
      p.synopsis, p.classification, p.disclosure, c.name AS channelName,
      ma.duration_ms AS durationMs, NULL AS positionMs, NULL AS completed
      ${publishedCatalogFrom}
      WHERE e.status='published' AND p.status='published'
        AND p.organization_id=e.organization_id AND p.rights_confirmed=1
      ORDER BY e.updated_at DESC,e.created_at DESC,e.id DESC
      LIMIT ? OFFSET ?
    `,
      )
      .bind(limit + 1, offset)
      .all<CatalogRow>();
    const items = results.slice(0, limit).map((row) => toCatalogItem(row, page.origin));
    const hasMore = results.length > limit && offset + limit <= 99999;
    return Response.json(
      {
        generatedAt: new Date().toISOString(),
        rails: items.length ? [{ id: "tngo-originals", title: "TNGO Originals", items }] : [],
        cursorVersion: CURSOR_VERSION,
        nextCursor: hasMore ? "public-" + (offset + limit) : null,
        hasMore,
      },
      {
        headers: {
          "cache-control": "public, s-maxage=30, stale-while-revalidate=120",
          vary: privateHeaders.vary,
        },
      },
    );
  }

  const url = new URL(request.url);
  const rawLimit = url.searchParams.get("limit");
  let limit = DEFAULT_CATALOG_LIMIT;
  if (rawLimit !== null) {
    if (!/^\d+$/.test(rawLimit)) {
      return Response.json(
        { error: "INVALID_LIMIT", message: "The requested page size is invalid." },
        { status: 400, headers: privateHeaders },
      );
    }
    const parsedLimit = Number(rawLimit);
    if (!Number.isSafeInteger(parsedLimit) || parsedLimit < 1) {
      return Response.json(
        { error: "INVALID_LIMIT", message: "The requested page size is invalid." },
        { status: 400, headers: privateHeaders },
      );
    }
    limit = Math.min(MAX_CATALOG_LIMIT, parsedLimit);
  }

  // Older clients may still present a subject-bearing cursor. Never issue one.
  const legacyScope = `catalog-home:${auth.principal.accountUserId}`;
  const scope = `catalog-page:${await accountSubjectScope(legacyScope)}`;
  const parsedCursor = readCatalogCursor(url.searchParams.get("cursor"), scope, legacyScope);
  if (!parsedCursor.ok) {
    return Response.json(
      { error: "INVALID_CURSOR", message: "Refresh the catalogue." },
      { status: 400, headers: privateHeaders },
    );
  }

  const db = getD1();
  const after = parsedCursor.key;
  const catalogQuery = after
    ? db
        .prepare(
          `
          ${publishedCatalogSelect}
          ${publishedCatalogFrom}
          LEFT JOIN playback_progress pp
            ON pp.episode_id = e.id AND pp.account_user_id = ?
          WHERE e.status = 'published' AND p.status = 'published'
            AND p.organization_id = e.organization_id AND p.rights_confirmed = 1
            AND (
              e.updated_at < ?
              OR (
                e.updated_at = ?
                AND (e.created_at < ? OR (e.created_at = ? AND e.id < ?))
              )
            )
          ORDER BY e.updated_at DESC, e.created_at DESC, e.id DESC
          LIMIT ?
        `,
        )
        .bind(
          auth.principal.accountUserId,
          after[0],
          after[0],
          after[1],
          after[1],
          after[2],
          limit + 1,
        )
        .all<CatalogRow>()
    : db
        .prepare(
          `
          ${publishedCatalogSelect}
          ${publishedCatalogFrom}
          LEFT JOIN playback_progress pp
            ON pp.episode_id = e.id AND pp.account_user_id = ?
          WHERE e.status = 'published' AND p.status = 'published'
            AND p.organization_id = e.organization_id AND p.rights_confirmed = 1
          ORDER BY e.updated_at DESC, e.created_at DESC, e.id DESC
          LIMIT ?
        `,
        )
        .bind(auth.principal.accountUserId, limit + 1)
        .all<CatalogRow>();

  // Only fetch the capped Continue Watching resume window on the first page.
  const resumeQuery = after
    ? Promise.resolve<{ results: CatalogRow[] }>({ results: [] })
    : db
        .prepare(
          `
          ${publishedCatalogSelect}
          ${publishedCatalogFrom}
          JOIN playback_progress pp
            ON pp.episode_id = e.id AND pp.account_user_id = ?
          WHERE e.status = 'published' AND p.status = 'published'
            AND p.organization_id = e.organization_id AND p.rights_confirmed = 1
            AND pp.position_ms >= 1000 AND COALESCE(pp.completed, 0) = 0
          ORDER BY pp.occurred_at DESC, e.id DESC
          LIMIT ?
        `,
        )
        .bind(auth.principal.accountUserId, RESUME_WINDOW_LIMIT)
        .all<CatalogRow>();

  const [catalogResult, resumeResult] = await Promise.all([catalogQuery, resumeQuery]);
  const origin = url.origin;
  const hasMore = catalogResult.results.length > limit;
  const pageRows = catalogResult.results.slice(0, limit);
  const lastRow = pageRows[pageRows.length - 1];
  const nextCursor =
    hasMore && lastRow
      ? writeCatalogCursor(scope, [lastRow.updatedAt, lastRow.createdAt, lastRow.episodeId])
      : null;

  const items = pageRows.map((row) => toCatalogItem(row, origin));
  const continueWatching = resumeResult.results
    .map((row) => toCatalogItem(row, origin))
    .filter((item) => item.resumePositionSeconds > 0 && !item.completed);

  const rails = [];
  if (continueWatching.length) {
    rails.push({ id: "continue-watching", title: "Continue Watching", items: continueWatching });
  }
  if (items.length) {
    rails.push({ id: "tngo-originals", title: "TNGO Originals", items });
  }

  return Response.json(
    {
      generatedAt: new Date().toISOString(),
      rails,
      cursorVersion: CURSOR_VERSION,
      nextCursor,
      hasMore,
    },
    { headers: privateHeaders },
  );
}
