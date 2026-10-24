// /news index: Figma page 05 News structure with correctly sized empty media tiles
// when stories are missing. Homepage HomeNewsSection stays hide-empty (TNGO 1).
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
  return <span className="edMedia edPlacecard" aria-hidden="true" />;
}

function TitleBars({ short = false }: { short?: boolean }) {
  return (
    <span className="edPlacecardCopy" aria-hidden="true">
      <span className="edPlacecardBar edPlacecardBarTitle" />
      {!short && <span className="edPlacecardBar edPlacecardBarMeta" />}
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
            <img
              src={story.image}
              alt={story.alt}
              loading={size === "lead" ? "eager" : "lazy"}
              width="1920"
              height="1080"
            />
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
                <a
                  href={c.sponsor.href}
                  rel="sponsored noopener"
                  target="_blank"
                >
                  <img
                    src={c.sponsor.logo.src}
                    width={c.sponsor.logo.width}
                    height={c.sponsor.logo.height}
                    alt="ShotBonus"
                  />
                </a>
              </span>
            )}
          </RowHeading>
          <div className="edGrid">
            {slots(feed.categories[c.id] ?? [], HOME_NEWS_ROW_SIZE).map(
              (story, index) => (
                <StoryOrPlacecard
                  key={story?.slug ?? `${c.id}-empty-${index}`}
                  story={story}
                />
              ),
            )}
          </div>
        </section>
      ))}
    </section>
  );
}
