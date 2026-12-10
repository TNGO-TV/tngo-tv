import { getD1 } from "../../db";

export type AcademyFreeVideo = {
  id: string;
  title: string;
  courseTitle: string;
  courseSlug: string;
  durationSeconds: number;
};

export async function getWatchFeaturedMediaId(): Promise<string | null> {
  try {
    const row = await getD1()
      .prepare("SELECT media_id AS mediaId FROM watch_featured WHERE organization_id = 'org_tngo'")
      .first<{ mediaId: string | null }>();
    return row?.mediaId?.trim() || null;
  } catch {
    return null;
  }
}

export async function setWatchFeaturedMediaId(
  mediaId: string | null,
  actorEmail: string,
): Promise<void> {
  const clean = mediaId?.trim() || null;
  const now = new Date().toISOString();
  await getD1()
    .prepare(
      `INSERT INTO watch_featured (organization_id, media_id, updated_at, updated_by)
       VALUES ('org_tngo', ?, ?, ?)
       ON CONFLICT(organization_id) DO UPDATE SET
         media_id = excluded.media_id,
         updated_at = excluded.updated_at,
         updated_by = excluded.updated_by`,
    )
    .bind(clean, now, actorEmail)
    .run();
}

export async function listFollowedChannelSlugs(accountUserId: string | null): Promise<string[]> {
  if (!accountUserId) return [];
  try {
    const rows = await getD1()
      .prepare(
        `SELECT c.slug
         FROM brand_channel_follows f
         JOIN channels c ON c.id = f.channel_id AND c.organization_id = f.organization_id
         WHERE f.organization_id = 'org_tngo' AND f.account_user_id = ?`,
      )
      .bind(accountUserId)
      .all<{ slug: string }>();
    return (rows.results ?? []).map((r) => r.slug);
  } catch {
    return [];
  }
}

export async function listAcademyFreeVideos(): Promise<AcademyFreeVideo[]> {
  try {
    const rows = await getD1()
      .prepare(
        `SELECT l.id, l.title, c.title AS courseTitle, c.slug AS courseSlug, l.duration_seconds AS durationSeconds
         FROM lessons l
         JOIN courses c ON c.id = l.course_id
         WHERE c.organization_id = 'org_tngo'
           AND c.status = 'published'
           AND l.status = 'published'
           AND l.kind = 'video'
           AND (l.is_free = 1 OR l.is_intro = 1)
         ORDER BY c.updated_at DESC, l.sequence ASC, l.id ASC
         LIMIT 12`,
      )
      .all<AcademyFreeVideo>();
    return rows.results ?? [];
  } catch {
    return [];
  }
}
