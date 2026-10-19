'use client';
import { useState } from 'react';
import { HOME_NEWS_CATEGORIES, HOME_NEWS_EDITION_COUNT, HOME_NEWS_ROW_SIZE, slots, type HomeNewsCategory, type HomeNewsCategoryId, type HomeNewsFeed, type HomeNewsStory } from '../../lib/domain/home-news';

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
      <img src={sponsor.logo.src} alt={sponsor.name} width={sponsor.logo.width} height={sponsor.logo.height} loading="lazy" />
    </a>
  </div>;
}

/** Homepage News: 16:9 lead, Monday MUSE editions, Latest grid and one row per series. */
export function HomeNewsSection({ feed, title = 'News' }: { feed: HomeNewsFeed; title?: string }) {
  const [filter, setFilter] = useState<HomeNewsCategoryId | null>(null);
  const selected = HOME_NEWS_CATEGORIES.find(category => category.id === filter) ?? null;
  const latest = selected ? feed.categories[selected.id] : feed.latest;
  const rows = HOME_NEWS_CATEGORIES.filter(category => category.id !== 'monday-muse');
  return <section className="homeNewsV3" id="news" aria-labelledby="home-news-title">
    <header className="homeNewsV3Head">
      <h2 id="home-news-title" className="homeRowTitle">{title}</h2>
      <div className="homeNewsPills" role="group" aria-label={title}>
        {HOME_NEWS_CATEGORIES.map(category => <button key={category.id} type="button" aria-pressed={filter === category.id}
          onClick={() => setFilter(value => value === category.id ? null : category.id)}>{category.pill}</button>)}
      </div>
    </header>
    <div className="homeNewsLeadRow">
      <StoryTile story={feed.lead} size="lead" />
      <div className="homeNewsEditions">
        <h3>Monday MUSE</h3>
        <ol>
          {slots(feed.editions, HOME_NEWS_EDITION_COUNT).map((story, index) => <li key={story?.slug ?? `edition-${index}`} className={story ? undefined : 'isEmpty'} aria-hidden={story ? undefined : true}>
            {story && <a href={story.href}><time dateTime={story.date}>{storyDate(story.date)}</time></a>}
          </li>)}
        </ol>
      </div>
    </div>
    <div className="homeNewsLatest">
      <h3 aria-live="polite">{selected ? selected.title : 'Latest'}</h3>
      <div className="homeNewsGridV3">
        {slots(latest, HOME_NEWS_ROW_SIZE).map((story, index) => <StoryTile key={story?.slug ?? `latest-${index}`} story={story} />)}
      </div>
    </div>
    {rows.map(category => <div key={category.id} className="homeNewsCategory" id={`news-${category.id}`} data-series={category.series}>
      <div className="homeNewsCategoryHead"><h3>{category.title}</h3><Sponsor category={category} /></div>
      <div className="homeNewsCategoryTiles">
        {slots(feed.categories[category.id], HOME_NEWS_ROW_SIZE).map((story, index) => <StoryTile key={story?.slug ?? `${category.id}-${index}`} story={story} size="row" />)}
      </div>
    </div>)}
    <div className="homeNewsMoreV3"><a className="homeButton isGhost" href="/news">View all</a></div>
  </section>;
}
