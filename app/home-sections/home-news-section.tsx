import { HOME_NEWS_CATEGORIES, HOME_NEWS_ROW_SIZE, slots, type HomeNewsCategory, type HomeNewsFeed, type HomeNewsStory } from '../../lib/domain/home-news';

function storyDate(date: string) {
  const parsed = new Date(`${date}T12:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function StoryTile({ story, size = 'card' }: { story: HomeNewsStory | null; size?: 'lead' | 'card' | 'row' }) {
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

function Sponsor({ category }: { category: HomeNewsCategory }) {
  const sponsor = category.sponsor;
  if (!sponsor) return null;
  return <div className="homeNewsSponsor">
    <span className="homeNewsSponsorRule" aria-hidden="true" />
    <span className="homeNewsSponsorLabel">Sponsored by</span>
    <a href={sponsor.href} rel="sponsored noopener" target="_blank">
      <img src={sponsor.logo.src} alt={sponsor.name} width={sponsor.logo.width} height={sponsor.logo.height} decoding="async" />
    </a>
  </div>;
}

/** Homepage News (owner order): 16:9 lead, then TNGO Sport News, Monday MUSE, Industry Watch, Brand Spotlight. */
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
    </div>
    {HOME_NEWS_CATEGORIES.map(category => <div key={category.id} className="homeNewsCategory" id={`news-${category.id}`} data-series={category.series}>
      <div className={`homeNewsCategoryHead${category.sponsor ? ' isSponsored' : ''}`}><h3>{category.title}</h3><Sponsor category={category} /></div>
      <div className="homeNewsCategoryTiles">
        {slots(feed.categories[category.id], HOME_NEWS_ROW_SIZE).map((story, index) => <StoryTile key={story?.slug ?? `${category.id}-${index}`} story={story} size="row" />)}
      </div>
    </div>)}
    <div className="homeNewsMoreV3"><a className="homeButton isGhost" href="/news">View all</a></div>
  </section>;
}
