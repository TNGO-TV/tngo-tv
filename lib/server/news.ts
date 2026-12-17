import { readPageCursor, cursorPage } from "../domain/page-cursor";
import { getD1 } from "../../db";
import { HEADLINE_SERIES, type NewsArticleRecord, type NewsSeries } from "../domain/news";

export const NEWS_COLUMNS = `slug, series, headline, blurb, lead_story AS leadStory, edition_date AS editionDate,
  hero_image_url AS heroImageUrl, hero_image_key AS heroImageKey, hero_width AS heroWidth, hero_height AS heroHeight,
  image_alt AS imageAlt, image_credit AS imageCredit,
  story_ids_json AS storyIdsJson, flare_ids_json AS flareIdsJson, section, sub_category AS subCategory, review_film_id AS reviewFilmId, brand_slug AS brandSlug,
  published_at AS publishedAt, updated_at AS updatedAt`;

/** Older installations contained approved Notion rows only. Once a workflow column exists,
 * private rows must remain hidden even if the publication view is temporarily unavailable. */
export async function readPublishedNews<T>(read: (table: string) => Promise<T>): Promise<T> {
  try {
    return await read("published_news");
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !/no such table: (?:main\.)?published_news\b/i.test(error.message)
    )
      throw error;
    return read(`(SELECT * FROM news_articles WHERE NOT EXISTS
      (SELECT 1 FROM pragma_table_info('news_articles') WHERE name IN ('source','state')))`);
  }
}

export async function listNewsArticles(
  options: {
    limit?: number;
    brandSlug?: string;
    series?: string;
    section?: string;
    cursor?: string | null;
  } = {},
) {
  const limit = Math.min(Math.max(Math.trunc(options.limit ?? 20) || 20, 1), 50);
  const filter = options.brandSlug
    ? ["brand_slug", options.brandSlug]
    : options.section
      ? ["section", options.section]
      : options.series
        ? ["series", options.series]
        : null;
  const scope = `news:${filter?.join(":") ?? "all"}`;
  const after = readPageCursor(options.cursor, scope, () => {
    throw new Error("INVALID_CURSOR");
  });
  const where = filter ? `WHERE ${filter[0]}=? AND` : "WHERE";
  return readPublishedNews(async (table) => {
    const query = getD1().prepare(
      `SELECT ${NEWS_COLUMNS} FROM ${table} ${where} (? IS NULL OR published_at<? OR (published_at=? AND slug>?)) ORDER BY published_at DESC, slug LIMIT ?`,
    );
    const statement = query.bind(
      ...(filter ? [filter[1]] : []),
      after?.[0] ?? null,
      after?.[0] ?? null,
      after?.[0] ?? null,
      after?.[1] ?? null,
      limit + 1,
    );
    return cursorPage(
      (await statement.all<NewsArticleRecord>()).results ?? [],
      limit,
      scope,
      (row) => [row.publishedAt, row.slug],
    );
  });
}

/** Fetch the latest stories and up to fifty per section and series in one read. */
export async function listHomeNewsArticles(): Promise<NewsArticleRecord[]> {
  const order = "published_at DESC, edition_date DESC, slug";
  const rows = await readPublishedNews((table) =>
    getD1()
      .prepare(
        `SELECT ${NEWS_COLUMNS} FROM (
    SELECT *, row_number() OVER (PARTITION BY section ORDER BY ${order}) AS section_position,
      row_number() OVER (PARTITION BY series ORDER BY ${order}) AS series_position
    FROM ${table}
  ) WHERE section_position <= 50 OR series_position <= 50 ORDER BY ${order}`,
      )
      .all<NewsArticleRecord>(),
  );
  return rows.results;
}

export async function getNewsArticle(slug: string): Promise<NewsArticleRecord | null> {
  return readPublishedNews((table) =>
    getD1()
      .prepare(`SELECT ${NEWS_COLUMNS}, body_json AS bodyJson FROM ${table} WHERE slug=?`)
      .bind(slug)
      .first<NewsArticleRecord>(),
  );
}

/** The Monday headline article: the newest Monday MUSE edition. */
export async function getLatestHeadlineArticle(): Promise<NewsArticleRecord | null> {
  return (await listNewsArticles({ series: HEADLINE_SERIES, limit: 1 }))[0] ?? null;
}

export async function listNewsSlugs(): Promise<string[]> {
  const slugs: string[] = [];
  let cursor: string | null = null;
  do {
    const page = await listNewsArticles({ limit: 50, cursor });
    slugs.push(...page.map((row) => row.slug));
    cursor = page.nextCursor;
  } while (cursor);
  return slugs;
}

export type NewsSeriesRow = { series: NewsSeries; articles: NewsArticleRecord[] };

export async function relatedNews(article: NewsArticleRecord, limit: number) {
  const result = await readPublishedNews((table) =>
    getD1()
      .prepare(
        `SELECT ${NEWS_COLUMNS} FROM ${table} WHERE slug <> ?
    AND (series = ? OR brand_slug = ?) ORDER BY (series = ?) DESC, published_at DESC, slug LIMIT ?`,
      )
      .bind(article.slug, article.series, article.brandSlug ?? null, article.series, limit)
      .all<NewsArticleRecord>(),
  );
  return result.results;
}
