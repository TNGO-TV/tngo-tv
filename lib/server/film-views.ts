import { getD1 } from "../../db";
import { channelMediaKind, freeMediaKey, freeViewingDay } from "../domain/free-viewing";

/**
 * View counts as brands and creators see them: verified paid members and free viewers are
 * always two separate lines. Trailer plays are included in each line.
 */
export type ViewLines = { member: number; free: number };

/** The first day of a reporting window of `days` days ending today (UTC). */
export function reportingStartDay(days: number, now = Date.now()) {
  return freeViewingDay(now - (days - 1) * 24 * 60 * 60 * 1000);
}

/** Per-video view lines for a channel's own videos, all time. Videos with no views get zeroes. */
export async function channelVideoViews(
  channel: { id: string; channelType: string },
  mediaIds: readonly string[],
): Promise<Map<string, ViewLines>> {
  const kind = channelMediaKind(channel.channelType);
  const lines = new Map<string, ViewLines>();
  if (!kind) return lines;
  const keys = new Map<string, string>();
  for (const id of mediaIds) {
    lines.set(id, { member: 0, free: 0 });
    keys.set(freeMediaKey(kind, id), id);
  }
  if (!keys.size) return lines;
  const rows = await getD1()
    .prepare(
      `SELECT totals.media_key AS mediaKey, totals.audience, SUM(totals.views) AS views
       FROM film_view_totals totals
       WHERE totals.media_key IN (SELECT ?1 || ':' || id FROM official_channel_media WHERE channel_id = ?2)
       GROUP BY totals.media_key, totals.audience`,
    )
    .bind(kind, channel.id)
    .all<{ mediaKey: string; audience: "member" | "free"; views: number }>();
  for (const row of rows.results) {
    const id = keys.get(row.mediaKey);
    const line = id === undefined ? undefined : lines.get(id);
    if (line) line[row.audience] = Number(row.views);
  }
  return lines;
}

/** A channel's view lines for the last `days` days, today included. */
export async function channelViewTotals(
  channel: { id: string; channelType: string },
  days: number,
): Promise<ViewLines & { days: number; trailers: ViewLines }> {
  const kind = channelMediaKind(channel.channelType);
  const out = { days, member: 0, free: 0, trailers: { member: 0, free: 0 } };
  if (!kind) return out;
  const rows = await getD1()
    .prepare(
      `SELECT totals.audience, totals.kind, SUM(totals.views) AS views
       FROM film_view_totals totals
       WHERE totals.day >= ?3
         AND totals.media_key IN (SELECT ?1 || ':' || id FROM official_channel_media WHERE channel_id = ?2)
       GROUP BY totals.audience, totals.kind`,
    )
    .bind(kind, channel.id, reportingStartDay(days))
    .all<{ audience: "member" | "free"; kind: "full" | "preview"; views: number }>();
  for (const row of rows.results) {
    out[row.audience] += Number(row.views);
    if (row.kind === "preview") out.trailers[row.audience] += Number(row.views);
  }
  return out;
}
