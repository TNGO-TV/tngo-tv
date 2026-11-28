import {
  HOME_NEWS_CATEGORIES,
  HOME_NEWS_ROW_SIZE,
  HOME_NEWS_SIDE_COUNT,
  type HomeNewsFeed,
  type HomeNewsStory,
} from "../../lib/domain/home-news";
import { RowHeading } from "../editorial/public-shell";
import { Placecard, TextPlaceholder } from "./placecard";
import type { FigmaNodeIds } from "./figma-node";

function StoryTile({
  story,
  size = "row",
}: {
  story: HomeNewsStory;
  size?: "lead" | "side" | "row";
}) {
  return (
    <article className={`edCard edNewsCard is-${size}`}>
      <a href={story.href}>
        {story.image ? (
          <span className="edMedia">
            <picture>
              {story.srcSet && (
                <source srcSet={story.srcSet} sizes="(max-width: 700px) 100vw, 50vw" />
              )}
              <img
                src={story.image}
                srcSet={story.srcSet ?? `${story.image} 1x`}
                sizes="(max-width: 700px) 100vw, 50vw"
                alt={story.alt}
                loading="lazy"
                width="1920"
                height="1080"
              />
            </picture>
          </span>
        ) : (
          <Placecard kind="image" />
        )}
        <span className="edNewsCopy">
          <h3>{story.headline}</h3>
          <time className="edMeta" dateTime={story.date}>
            {new Date(story.date + "T12:00:00Z").toLocaleDateString("en-GB", {
              day: "numeric",
              month: "short",
              year: "numeric",
              timeZone: "UTC",
            })}
          </time>
        </span>
      </a>
    </article>
  );
}

function NewsPlacecardTile({ size = "row" }: { size?: "lead" | "side" | "row" }) {
  return (
    <article
      className={`edCard edNewsCard is-${size} edNewsPlacecard`}
      data-placecard="true"
      aria-hidden="true"
    >
      <div className="edNewsEmptyCard">
        <Placecard kind="image" />
        <span className="edNewsCopy">
          {size === "side" && <TextPlaceholder as="span" text="Label" className="edLabel" />}
          <TextPlaceholder as="h3" text="Title" />
          {size !== "side" && <TextPlaceholder as="span" text="Label" className="edMeta" />}
        </span>
      </div>
    </article>
  );
}

function padStories(
  stories: readonly HomeNewsStory[],
  count: number,
  size: "lead" | "side" | "row",
) {
  const items = stories.slice(0, count);
  const tiles = items.map((story) => <StoryTile key={story.slug} story={story} size={size} />);
  for (let i = items.length; i < count; i++) {
    tiles.push(<NewsPlacecardTile key={`placecard-${size}-${i}`} size={size} />);
  }
  return tiles;
}

export function HomeNewsSection({
  feed,
  title = "News",
  full = false,
  figma,
  frame,
}: {
  feed: HomeNewsFeed;
  title?: string;
  full?: boolean;
  figma?: FigmaNodeIds;
  frame?: React.ReactNode;
}) {
  if (frame !== undefined) return <>{frame}</>;
  // News is never hidden (owner, 27 Oct): empty slots keep the Figma tile counts as placeholders.
  const placecards = true;

  const categoryRows = HOME_NEWS_CATEGORIES.filter((c) => c.id !== "monday-muse").filter(
    (c) => placecards || feed.categories[c.id]?.length,
  );

  return (
    <section
      className="edSection edNews"
      id="news"
      data-figma-phone={figma?.[0]}
      data-figma-desktop={figma?.[1]}
      data-figma-tv={figma?.[2]}
    >
      {(placecards || feed.lead) && (
        <>
          <RowHeading title={title} href="/news#feature" />
          <div
            className={`edNewsLead${placecards || feed.side.length ? "" : " edSolo"}`}
            id="feature"
          >
            {feed.lead ? (
              <StoryTile story={feed.lead} size="lead" />
            ) : (
              <NewsPlacecardTile size="lead" />
            )}
            {(placecards || feed.side.length > 0) && (
              <div className="edNewsLatest">
                {placecards
                  ? padStories(feed.side, HOME_NEWS_SIDE_COUNT, "side")
                  : feed.side
                      .slice(0, HOME_NEWS_SIDE_COUNT)
                      .map((story) => <StoryTile key={story.slug} story={story} size="side" />)}
              </div>
            )}
          </div>
        </>
      )}
      {categoryRows.map((c) => (
        <section className="edNewsCategory" id={c.id} key={c.id}>
          <RowHeading title={c.title} href={`/news#${c.id}`}>
            {c.sponsor && (
              <span className="edSponsor">
                <span>Sponsored by</span>
                <a href={c.sponsor.href} rel="sponsored noopener" target="_blank">
                  <picture>
                    <img
                      src={c.sponsor.logo.src}
                      srcSet={`${c.sponsor.logo.src} 1x`}
                      loading="lazy"
                      width={c.sponsor.logo.width}
                      height={c.sponsor.logo.height}
                      alt="ShotBonus"
                    />
                  </picture>
                </a>
              </span>
            )}
          </RowHeading>
          <div className="edGrid">
            {placecards
              ? padStories(
                  feed.categories[c.id] ?? [],
                  full
                    ? Math.max(HOME_NEWS_ROW_SIZE, feed.categories[c.id]?.length ?? 0)
                    : HOME_NEWS_ROW_SIZE,
                  "row",
                )
              : (feed.categories[c.id] ?? [])
                  .slice(0, full ? 50 : HOME_NEWS_ROW_SIZE)
                  .map((story) => <StoryTile key={story.slug} story={story} />)}
          </div>
        </section>
      ))}
    </section>
  );
}
