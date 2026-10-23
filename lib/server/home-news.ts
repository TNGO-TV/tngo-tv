import { listNewsArticles } from "./news";
import {
  articleImage,
  articlePath,
  NEWS_SECTIONS,
  type NewsArticleRecord,
} from "../domain/news";
import {
  emptyHomeNewsFeed,
  groupHomeNews,
  type HomeNewsStory,
} from "../domain/home-news";
import { publicTitle } from "../domain/home-editorial";
export function publicNewsArticle(a: NewsArticleRecord) {
  return publicTitle(a.headline);
}
export function homeNewsStory(a: NewsArticleRecord): HomeNewsStory {
  return {
    slug: a.slug,
    series:
      a.section === "feature" ? "monday-muse" : (a.section ?? "monday-muse"),
    headline: a.headline,
    date: a.editionDate,
    href: articlePath(a.slug),
    image:
      a.heroImageKey &&
      a.heroWidth &&
      a.heroHeight &&
      Math.abs(a.heroWidth / a.heroHeight - 16 / 9) < 0.002
        ? articleImage(a, 1280)
        : null,
    alt: a.imageAlt || a.headline,
  };
}
export async function homepageNewsFeed(full = false) {
  try {
    const [latest, ...sections] = await Promise.all([
      listNewsArticles({ limit: 50 }),
      ...NEWS_SECTIONS.map((s) =>
        listNewsArticles({ section: s.id, limit: 50 }),
      ),
    ]);
    const valid = latest.filter(publicNewsArticle),
      features = sections[0].filter(publicNewsArticle),
      stories = sections.flat().filter(publicNewsArticle).map(homeNewsStory);
    const feed = groupHomeNews(
      stories,
      features[0]
        ? homeNewsStory(features[0])
        : valid[0]
          ? homeNewsStory(valid[0])
          : null,
      valid.map(homeNewsStory),
    );
    if (full)
      for (const section of NEWS_SECTIONS.filter((s) => s.id !== "feature"))
        feed.categories[section.id] = sections[NEWS_SECTIONS.indexOf(section)]
          .filter(publicNewsArticle)
          .map(homeNewsStory);
    return feed;
  } catch {
    return emptyHomeNewsFeed();
  }
}
