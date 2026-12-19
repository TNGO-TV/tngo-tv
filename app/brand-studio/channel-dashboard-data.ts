"use server";
import { getD1 } from "../../db";
import { brandStudioAccessForEmail } from "../../lib/server/brand-studio";
import { getCustomerContext } from "../../lib/server/customer-context";
import { channelMediaKind } from "../../lib/domain/free-viewing";
import { logError } from "../../lib/server/log";

/** Read-only server action. Every invocation resolves current identity and channel membership. */
export async function readChannelDashboardReport(slug: string, days: number) {
  if (typeof slug !== "string" || slug.length > 120 || (days !== 7 && days !== 30)) return null;
  const user = getCustomerContext()?.user;
  if (!user) return null;
  const principal = await brandStudioAccessForEmail(user.email, user.accountUserId);
  const channel = principal?.channels.find((candidate) => candidate.slug === slug);
  if (!principal || !channel) return null;
  try {
    const today = new Date().toISOString().slice(0, 10);
    const day = (offset: number) =>
      new Date(Date.parse(today) + offset * 86400000).toISOString().slice(0, 10);
    const start = day(1 - days),
      previousStart = day(1 - days * 2),
      end = day(1);
    const db = getD1();
    const scope = [principal.organizationId, channel.id];
    const [views, watch, follows, content] = await Promise.all([
      db
        .prepare(
          `SELECT v.day, v.audience, SUM(v.views) AS count FROM film_view_totals v
        WHERE v.day >= ? AND v.day < ? AND v.media_key IN
        (SELECT ? || ':' || id FROM official_channel_media WHERE organization_id = ? AND channel_id = ?)
        GROUP BY v.day, v.audience`,
        )
        .bind(previousStart, end, channelMediaKind(channel.channelType) ?? "unsupported", ...scope)
        .all<{ day: string; audience: "member" | "free"; count: number }>(),
      db
        .prepare(
          `SELECT substr(w.started_at,1,10) AS day, SUM(w.credited_ms) AS milliseconds FROM watch_time_sessions w
        WHERE w.started_at >= ? AND w.started_at < ? AND w.film_id IN
        (SELECT id FROM official_channel_media WHERE organization_id = ? AND channel_id = ?)
        GROUP BY substr(w.started_at,1,10)`,
        )
        .bind(previousStart, end, ...scope)
        .all<{ day: string; milliseconds: number }>(),
      db
        .prepare(
          `SELECT substr(created_at,1,10) AS day, COUNT(*) AS count FROM brand_channel_follows
        WHERE organization_id = ? AND channel_id = ? AND created_at >= ? AND created_at < ?
        GROUP BY substr(created_at,1,10)`,
        )
        .bind(...scope, previousStart, end)
        .all<{ day: string; count: number }>(),
      db
        .prepare(
          `SELECT CASE WHEN m.media_kind <> 'video' THEN 'Images' WHEN v.video_format = 'short_form' THEN 'Stories' ELSE 'Films' END AS label, COUNT(*) AS count
        FROM (SELECT * FROM official_channel_media WHERE organization_id = ? AND channel_id = ? AND inclusion_status IN ('included_private','included_public')) m
        LEFT JOIN official_channel_video_details v ON v.media_id = m.id AND v.organization_id = m.organization_id AND v.channel_id = m.channel_id
        GROUP BY label
        UNION ALL SELECT 'Flares' AS label, COUNT(*) AS count FROM brand_flares WHERE organization_id = ? AND channel_id = ?`,
        )
        .bind(...scope, ...scope)
        .all<{ label: string; count: number }>(),
    ]);
    const series = Array.from({ length: days * 2 }, (_, i) => {
      const date = day(1 - days * 2 + i);
      const rows = views.results.filter((row) => row.day === date);
      return {
        day: date,
        member: rows
          .filter((row) => row.audience === "member")
          .reduce((n, r) => n + Number(r.count), 0),
        free: rows
          .filter((row) => row.audience === "free")
          .reduce((n, r) => n + Number(r.count), 0),
        watchMinutes: watch.results
          .filter((row) => row.day === date)
          .reduce((n, r) => n + Number(r.milliseconds) / 60000, 0),
        follows: follows.results
          .filter((row) => row.day === date)
          .reduce((n, r) => n + Number(r.count), 0),
      };
    });
    return {
      days,
      start,
      end: today,
      current: series.slice(days),
      previous: series.slice(0, days),
      content: content.results.map((row) => ({ label: row.label, count: Number(row.count) })),
      storeClicks: null,
      zinzanClicks: null,
    };
  } catch (error) {
    logError("studio.dashboard.report", error, { status: 503 });
    return null;
  }
}
