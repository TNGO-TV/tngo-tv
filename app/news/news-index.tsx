// /news index: Figma page 05 News structure with correctly sized empty media tiles
// when stories are missing. News is never hidden (owner, 27 Oct).
import {
  HOME_NEWS_CATEGORIES,
  HOME_NEWS_ROW_SIZE,
  HOME_NEWS_SIDE_COUNT,
  slots,
  type HomeNewsFeed,
  type HomeNewsStory,
} from "../../lib/domain/home-news";
import { RowHeading } from "../editorial/public-shell";
import "./news-placecards.css";

function MediaPlacecard() {
  return <span className="edMedia edPlacecard" data-placeholder-kind="image" />;
}

function TitleBars({ short = false }: { short?: boolean }) {
  return (
    <span className="edPlacecardCopy" aria-hidden="true">
      <span className="edTextPlaceholder edPlacecardText" data-placeholder="text">
        Title
      </span>
      {!short && (
        <span
          className="edTextPlaceholder edPlacecardText edPlacecardMetaText"
          data-placeholder="text"
        >
          Label
        </span>
      )}
    </span>
  );
}

function StoryOrPlacecard({
  story,
  size = "row",
}: {
  story: HomeNewsStory | null;
  size?: "lead" | "side" | "row";
}) {
  if (!story) {
    return (
      <article className={`edCard edNewsCard is-${size} edPlacecardCard`} aria-hidden="true">
        <MediaPlacecard />
        <TitleBars short={size === "side"} />
      </article>
    );
  }
  return (
    <article className={`edCard edNewsCard is-${size}`}>
      <a href={story.href}>
        {story.image ? (
          <span className="edMedia">
            <>
              {size === "lead" && (
                <link
                  rel="preload"
                  as="image"
                  href={story.image}
                  imageSrcSet={story.srcSet}
                  imageSizes="(max-width: 700px) 100vw, 50vw"
                  fetchPriority="high"
                />
              )}
              <picture>
                {story.srcSet && (
                  <source srcSet={story.srcSet} sizes="(max-width: 700px) 100vw, 50vw" />
                )}
                <img
                  src={story.image}
                  srcSet={story.srcSet ?? `${story.image} 1x`}
                  sizes="(max-width: 700px) 100vw, 50vw"
                  alt={story.alt}
                  loading={size === "lead" ? "eager" : "lazy"}
                  fetchPriority={size === "lead" ? "high" : undefined}
                  width="1920"
                  height="1080"
                />
              </picture>
            </>
          </span>
        ) : (
          <MediaPlacecard />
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

/** /news index body: Feature + 4 latest, then Sport (ShotBonus), Brand Spotlight, Industry Watch — always. */
export function NewsIndexSection({ feed }: { feed: HomeNewsFeed }) {
  const categories = HOME_NEWS_CATEGORIES.filter((c) => c.id !== "monday-muse");
  return (
    <section className="edSection edNews" id="news">
      <RowHeading title="News" href="/news#feature" />
      <div className="edNewsLead" id="feature">
        <StoryOrPlacecard story={feed.lead} size="lead" />
        <div className="edNewsLatest">
          {slots(feed.side, HOME_NEWS_SIDE_COUNT).map((story, index) => (
            <StoryOrPlacecard
              key={story?.slug ?? `side-empty-${index}`}
              story={story}
              size="side"
            />
          ))}
        </div>
      </div>
      {categories.map((c) => (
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
            {slots(feed.categories[c.id] ?? [], HOME_NEWS_ROW_SIZE).map((story, index) => (
              <StoryOrPlacecard key={story?.slug ?? `${c.id}-empty-${index}`} story={story} />
            ))}
          </div>
        </section>
      ))}
    </section>
  );
}
