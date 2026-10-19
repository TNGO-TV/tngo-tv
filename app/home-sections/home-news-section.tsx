import Link from 'next/link';
import { SponsorLockup } from './sponsor-lockup';
import { HOME_NEWS_CATEGORIES, HOME_NEWS_ROW_SIZE, HOME_NEWS_SIDE_COUNT, slots, type HomeNewsFeed, type HomeNewsStory } from '../../lib/domain/home-news';

function storyDate(date: string) {
  const parsed = new Date(`${date}T12:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function StoryTile({ story, size = 'row' }: { story: HomeNewsStory | null; size?: 'lead' | 'side' | 'row' }) {
  if (!story) return <div className={`homeNewsTile is-${size} isEmpty`} aria-hidden="true"><span className="homeNewsMedia" /></div>;
  const date = storyDate(story.date);
  return <article className={`homeNewsTile is-${size}`}>
    <a href={story.href}>
      <span className="homeNewsMedia">{story.image && <img src={story.image} alt={story.alt} loading={size === 'lead' ? 'eager' : 'lazy'} decoding="async" />}</span>
      <span className="homeNewsCopy">
        <span className="homeNewsHeadline">{story.headline}</span>
        {date && <time dateTime={story.date}>{date}</time>}
      </span>
    </a>
  </article>;
}


/** Homepage News (owner order): BKFC top (16:9 feature + three stacked stories), then TNGO Sport News, Monday MUSE, Industry Watch, Brand Spotlight. */
export function HomeNewsSection({ feed, title = 'News' }: { feed: HomeNewsFeed; title?: string }) {
  return <section className="homeNewsV3" id="news" aria-labelledby="home-news-title">
    <header className="homeNewsV3Head">
      <h2 id="home-news-title" className="homeRowTitle">{title}</h2>
      <nav className="homeNewsPills" aria-label={title}>
        {HOME_NEWS_CATEGORIES.map(category => <a key={category.id} href={`#news-${category.id}`}>{category.pill}</a>)}
      </nav>
    </header>
    <div className="homeNewsLeadRow">
      <StoryTile story={feed.lead} size="lead" />
      <div className="homeNewsSide">
        {slots(feed.side, HOME_NEWS_SIDE_COUNT).map((story, index) => <StoryTile key={story?.slug ?? `side-${index}`} story={story} size="side" />)}
      </div>
    </div>
    {HOME_NEWS_CATEGORIES.map(category => <div key={category.id} className="homeNewsCategory" id={`news-${category.id}`} data-series={category.series}>
      <div className={`homeNewsCategoryHead${category.sponsor ? ' isSponsored' : ''}`}><h3>{category.title}</h3><SponsorLockup sponsor={category.sponsor} /></div>
      <div className="homeNewsCategoryTiles">
        {slots(feed.categories[category.id], HOME_NEWS_ROW_SIZE).map((story, index) => <StoryTile key={story?.slug ?? `${category.id}-${index}`} story={story} size="row" />)}
      </div>
    </div>)}
    <div className="homeNewsMoreV3"><Link className="homeButton isGhost" href="/news">View all</Link></div>
  </section>;
}
