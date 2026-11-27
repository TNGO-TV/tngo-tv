import { heroSrcSet } from "../domain/news-image";
import { listHomeNewsArticles } from "./news";
import {
  articleImage,
  hasNewsPhoto,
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
    image: hasNewsPhoto(a) ? articleImage(a, 1280) : null,
    srcSet: a.heroImageKey && hasNewsPhoto(a) ? heroSrcSet(a.heroImageKey) : undefined,
    alt: a.imageAlt || a.headline,
  };
}
export async function homepageNewsFeed(full = false) {
  try {
    const articles = await listHomeNewsArticles();
    const latest = articles.slice(0, 50);
    const sections = NEWS_SECTIONS.map(section => articles.filter(article => article.section === section.id));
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
