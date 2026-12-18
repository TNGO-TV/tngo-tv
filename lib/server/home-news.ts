import { logError } from "./log";
import { heroSrcSet } from "../domain/news-image";
import { listHomeNewsArticles } from "./news";
import {
  articleImage,
  hasNewsPhoto,
  articlePath,
  NEWS_SERIES,
  type NewsArticleRecord,
} from "../domain/news";
import { emptyHomeNewsFeed, groupHomeNews, type HomeNewsStory } from "../domain/home-news";
import { publicTitle } from "../domain/home-editorial";
export function publicNewsArticle(a: NewsArticleRecord) {
  return publicTitle(a.headline);
}
export function homeNewsStory(a: NewsArticleRecord): HomeNewsStory {
  return {
    slug: a.slug,
    series: a.series,
    headline: a.headline,
    blurb: a.blurb || a.leadStory || undefined,
    date: a.editionDate,
    href: articlePath(a.slug),
    image: hasNewsPhoto(a) ? articleImage(a, 1280) : null,
    srcSet: a.heroImageKey && hasNewsPhoto(a) ? heroSrcSet(a.heroImageKey) : undefined,
    alt: a.imageAlt || a.headline,
  };
}
export async function homepageNewsFeed(full = false) {
  try {
    const articles = (await listHomeNewsArticles()).filter(publicNewsArticle);
    const stories = articles.slice(0, 50).map(homeNewsStory);
    const groups = NEWS_SERIES.map((series) =>
      articles
        .filter((article) => article.series === series.id)
        .slice(0, full ? 50 : 5)
        .map(homeNewsStory),
    );
    const muse = groups[NEWS_SERIES.findIndex((series) => series.id === "monday-muse")];
    const feed = groupHomeNews(
      groups.flat(),
      (full ? muse[0] : stories[0]) ?? stories[0] ?? null,
      stories,
    );
    if (full)
      for (const [i, group] of groups.entries())
        feed.categories[NEWS_SERIES[i].id as keyof typeof feed.categories] = group;
    return feed;
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    if (
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.home.news", error);
    }

    return emptyHomeNewsFeed();
  }
}
