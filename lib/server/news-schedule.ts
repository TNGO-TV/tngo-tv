export async function publishScheduledNews(db: D1Database) {
  await db
    .prepare(
      `UPDATE news_articles SET state='Published', published_at=scheduled_at, scheduled_at=NULL,
    version=version+1 WHERE state='Approved' AND scheduled_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
    )
    .run();
}
