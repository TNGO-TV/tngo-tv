import type { Metadata } from "next";
import { defaultHomepage } from '../lib/domain/homepage';
import { publicHomepage } from '../lib/server/homepage';
import { getLatestHeadlineArticle, listNewsArticles } from '../lib/server/news';
import { articleImage, articlePath, type NewsArticleRecord } from '../lib/domain/news';
import { HOME_NEWS_CATEGORIES, HOME_NEWS_ROW_SIZE, HOME_NEWS_SIDE_COUNT, emptyHomeNewsFeed, groupHomeNews, type HomeNewsFeed, type HomeNewsStory } from '../lib/domain/home-news';
import { upcomingFeaturedEvents } from '../lib/domain/featured-events';
import { HomepageView } from './homepage-view';

export const metadata: Metadata = { alternates: { canonical: "/" } };

export const dynamic = 'force-dynamic';

function newsStory(article: NewsArticleRecord): HomeNewsStory {
  return { slug: article.slug, series: article.series, headline: article.headline, date: article.editionDate, href: articlePath(article.slug), image: articleImage(article, 1280), alt: article.imageAlt || article.headline };
}

/** Published stories only: news_articles holds Approved rows and nothing else. */
async function homeNews(): Promise<HomeNewsFeed> {
  const [latest, headline, ...series] = await Promise.allSettled([
    listNewsArticles({ limit: HOME_NEWS_SIDE_COUNT + 1 }),
    getLatestHeadlineArticle(),
    ...HOME_NEWS_CATEGORIES.map(category => listNewsArticles({ series: category.series, limit: HOME_NEWS_ROW_SIZE })),
  ]);
  if (latest.status === 'rejected') return emptyHomeNewsFeed();
  const lead = headline.status === 'fulfilled' && headline.value ? newsStory(headline.value) : null;
  const stories = series.flatMap(result => result.status === 'fulfilled' ? result.value : []).map(newsStory);
  return groupHomeNews(stories, lead, latest.value.map(newsStory));
}

export default async function Home() {
  let content = defaultHomepage;
  try {
    content = await publicHomepage();
  } catch {
    // Keep the explicitly selected public edition available during a database outage.
  }
  let news = emptyHomeNewsFeed();
  try {
    news = await homeNews();
  } catch {
    // News keeps its empty tiles when the database is unavailable.
  }
  return <HomepageView content={content} news={news} events={upcomingFeaturedEvents()} />;
}
