// Owner decision (11 Oct 2026): each founding brand shows only its three featured films
// on tngo.tv; the others become private drafts for the team to practise publishing.
// Reversible: records are kept (no deletion) and the exact list changed is printed with a
// Time Travel bookmark taken before the change. Env: CLOUDFLARE_API_TOKEN
import { readFile } from "node:fs/promises";
const PROD_D1 = "1a8c5a4d-d405-4d0f-a3f4-4a1d48318bb5", token = process.env.CLOUDFLARE_API_TOKEN?.trim();
async function cf(path, init = {}) {
  const r = await fetch(`https://api.cloudflare.com/client/v4${path}`, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" } });
  const b = await r.json(); if (!r.ok || b.success === false) throw new Error(`${r.status} ${JSON.stringify(b.errors).slice(0, 200)}`); return b.result;
}
const account = (await cf("/accounts"))[0].id;
const q = async (sql, params = []) => (await cf(`/accounts/${account}/d1/database/${PROD_D1}/query`, { method: "POST", body: JSON.stringify({ sql, params }) }))[0].results;
const config = await readFile(new URL("../../lib/domain/manufacturer-channels.ts", import.meta.url), "utf8");
const featured = [...config.matchAll(/featuredVideoIds:\s*\[([^\]]*)\]/g)].flatMap(m => [...m[1].matchAll(/"(official_media_[a-f0-9]+)"/g)].map(x => x[1]));
if (featured.length !== 10) throw new Error("expected 10 featured films, found " + featured.length);
const slugs = ["pof-usa", "hardy-rifles", "archon-firearms", "grayboe-rifle-stocks"];
const bookmark = (await cf(`/accounts/${account}/d1/database/${PROD_D1}/time_travel/bookmark`)).bookmark;
const list = featured.map(() => "?").join(","), brands = slugs.map(() => "?").join(",");
const targets = await q(`SELECT ocm.id, c.slug, ocm.title FROM official_channel_media ocm JOIN channels c ON c.id = ocm.channel_id
  WHERE c.slug IN (${brands}) AND ocm.media_kind = 'video' AND ocm.inclusion_status = 'included_public' AND ocm.id NOT IN (${list})`, [...slugs, ...featured]);
for (const t of targets)
  await q(`UPDATE official_channel_media SET inclusion_status = 'source_alias_private', release_status = 'draft_only' WHERE id = ? AND inclusion_status = 'included_public'`, [t.id]);
const after = await q(`SELECT c.slug, count(*) AS publicFilms FROM official_channel_media ocm JOIN channels c ON c.id = ocm.channel_id
  WHERE c.slug IN (${brands}) AND ocm.media_kind = 'video' AND ocm.inclusion_status = 'included_public' GROUP BY c.slug`, slugs);
console.log("FEATURED_ONLY " + JSON.stringify({ bookmarkBefore: bookmark, madePrivate: targets.length, byBrand: targets.reduce((a, t) => ({ ...a, [t.slug]: (a[t.slug] ?? 0) + 1 }), {}), publicNow: after, ids: targets.map(t => t.id) }));
