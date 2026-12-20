import { getD1 } from "../../../../../../db";
import { requireViewer, requireSameOrigin } from "../../../../../../lib/server/request";
import { sha256Hex } from "../../../../../../lib/server/crypto";
import { getPublicWatchFilm } from "../../../../../../lib/server/public-watch-film";

const headers = { "cache-control": "private, no-store" };
type Context = { params: Promise<{ itemId: string }> };
async function scope(request: Request, context: Context) {
  const auth = await requireViewer(request);
  if (auth.response) return { response: auth.response } as const;
  const { itemId } = await context.params;
  if (!(await getPublicWatchFilm(itemId)))
    return { response: Response.json({ error: "NOT_FOUND" }, { status: 404, headers }) } as const;
  return { itemId, viewer: await sha256Hex(`watch\n${auth.principal.accountUserId}`) } as const;
}
async function state(itemId: string, viewer: string) {
  const row = await getD1()
    .prepare(
      "SELECT reaction,bunker,flipped FROM watch_film_actions WHERE film_id=? AND viewer_hash=?",
    )
    .bind(itemId, viewer)
    .first<{ reaction: "hit" | "miss" | null; bunker: number; flipped: number }>();
  return {
    reaction: row?.reaction ?? null,
    bunker: row?.bunker === 1,
    flipped: row?.flipped === 1,
  };
}
export async function GET(request: Request, context: Context) {
  const resolved = await scope(request, context);
  if (resolved.response) return resolved.response;
  return Response.json(await state(resolved.itemId, resolved.viewer), { headers });
}
export async function PUT(request: Request, context: Context) {
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  const resolved = await scope(request, context);
  if (resolved.response) return resolved.response;
  const body = (await request.json().catch(() => null)) as {
    kind?: string;
    active?: boolean;
  } | null;
  if (
    !body ||
    !["hit", "miss", "bunker", "flip"].includes(body.kind ?? "") ||
    typeof body.active !== "boolean"
  )
    return Response.json({ error: "INVALID_ACTION" }, { status: 400, headers });
  const db = getD1();
  const since = new Date(Date.now() - 60_000).toISOString();
  const recent = await db
    .prepare("SELECT COUNT(*) AS n FROM watch_film_actions WHERE viewer_hash=? AND updated_at>=?")
    .bind(resolved.viewer, since)
    .first<{ n: number }>();
  if ((recent?.n ?? 0) >= 30)
    return Response.json({ error: "RATE_LIMITED" }, { status: 429, headers });
  const column = body.kind === "bunker" ? "bunker" : body.kind === "flip" ? "flipped" : "reaction";
  const value = column === "reaction" ? (body.active ? body.kind : null) : Number(body.active);
  // Column is selected exclusively from the fixed allowlist above; Hit/Miss share one field.
  await db
    .prepare(
      `INSERT INTO watch_film_actions (film_id,viewer_hash,${column},updated_at) VALUES (?,?,?,?)
    ON CONFLICT(film_id,viewer_hash) DO UPDATE SET ${column}=excluded.${column},updated_at=excluded.updated_at`,
    )
    .bind(resolved.itemId, resolved.viewer, value, new Date().toISOString())
    .run();
  return Response.json(await state(resolved.itemId, resolved.viewer), { headers });
}
