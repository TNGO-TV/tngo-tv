// Homepage News model. Each category is fed by one news series (news_articles.series).
// Monday MUSE is live today; Industry Watch, Brand Spotlight and Sport plug in when their
// series is imported from the "TNGO News — Series" Notion database. A category with no
// published stories is hidden.

export type HomeNewsCategoryId = "monday-muse" | "industry-watch" | "brand-spotlight" | "sport";

export type HomeNewsSponsor = {
  name: string;
  href: string;
  logo: { src: string; width: number; height: number };
};

export type HomeNewsCategory = {
  id: HomeNewsCategoryId;
  /** The news_articles.series value that feeds this category. */
  series: string;
  /** Short name for the category pill. */
  pill: string;
  /** Row heading. */
  title: string;
  sponsor?: HomeNewsSponsor;
};

/** ShotBonus.com sponsors TNGO Sport News and the Featured Events strip (LOCKUP-SPEC: real lockup, scale by height only). */
export const SHOTBONUS_SPONSOR: HomeNewsSponsor = Object.freeze({
  name: "ShotBonus.com",
  href: "https://shotbonus.com",
  logo: Object.freeze({ src: "/sponsors/shotbonus/shotbonus-lockup.png", width: 832, height: 132 }),
});

/** Owner order (19 Oct 2026): lead story, then these rows and pills top to bottom; matches the News index. */
export const HOME_NEWS_CATEGORIES: readonly HomeNewsCategory[] = Object.freeze([
  {
    id: "sport",
    series: "sport",
    pill: "Sport",
    title: "Sport",
    sponsor: SHOTBONUS_SPONSOR,
  },
  { id: "monday-muse", series: "monday-muse", pill: "Monday MUSE", title: "Monday MUSE" },
  {
    id: "brand-spotlight",
    series: "brand-spotlight",
    pill: "Brand Spotlight",
    title: "Brand Spotlight",
  },
  {
    id: "industry-watch",
    series: "industry-watch",
    pill: "Industry Watch",
    title: "Industry Watch",
  },
]);

/** Published stories per homepage section. */
export const HOME_NEWS_ROW_SIZE = 3;
/** Four latest stories beside the 16:9 Feature. */
export const HOME_NEWS_SIDE_COUNT = 4;

export type HomeNewsStory = {
  slug: string;
  series: string;
  headline: string;
  date: string;
  href: string;
  image: string | null;
  srcSet?: string;
  alt: string;
};

export type HomeNewsFeed = {
  /** The feature: getLatestHeadlineArticle(). */
  lead: HomeNewsStory | null;
  /** The next HOME_NEWS_SIDE_COUNT stories from listNewsArticles(), excluding the feature. */
  side: HomeNewsStory[];
  categories: Record<HomeNewsCategoryId, HomeNewsStory[]>;
};

export const emptyHomeNewsFeed = (): HomeNewsFeed => ({
  lead: null,
  side: [],
  categories: { "monday-muse": [], "industry-watch": [], "brand-spotlight": [], sport: [] },
});

export function homeNewsCategoryFor(series: string): HomeNewsCategory | undefined {
  return HOME_NEWS_CATEGORIES.find((category) => category.series === series);
}

/** Groups published stories (newest first) into the homepage News sections. */
export function groupHomeNews(
  stories: HomeNewsStory[],
  headline: HomeNewsStory | null,
  latest?: HomeNewsStory[],
): HomeNewsFeed {
  const feed = emptyHomeNewsFeed();
  const seen = new Set<string>();
  const unique = stories.filter((story) => !seen.has(story.slug) && seen.add(story.slug));
  feed.lead = headline ?? unique[0] ?? null;
  for (const story of unique) {
    const category = homeNewsCategoryFor(story.series);
    if (category && feed.categories[category.id].length < HOME_NEWS_ROW_SIZE)
      feed.categories[category.id].push(story);
  }
  feed.side = (latest ?? unique)
    .filter((story) => story.slug !== feed.lead?.slug)
    .slice(0, HOME_NEWS_SIDE_COUNT);
  return feed;
}

/** Pads a list to a fixed length so empty slots keep their size. */
export function slots<T>(items: T[], length: number): Array<T | null> {
  return Array.from({ length: Math.max(length, items.length) }, (_, index) => items[index] ?? null);
}
