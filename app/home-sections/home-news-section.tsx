import {
  HOME_NEWS_CATEGORIES,
  type HomeNewsFeed,
  type HomeNewsStory,
} from "../../lib/domain/home-news";
import { RowHeading } from "../editorial/public-shell";
export function StoryTile({
  story,
  size = "row",
}: {
  story: HomeNewsStory;
  size?: "lead" | "side" | "row";
}) {
  return (
    <article className={`edCard edNewsCard is-${size}`}>
      <a href={story.href}>
        {story.image && (
          <span className="edMedia">
            <img
              src={story.image}
              alt={story.alt}
              loading={size === "lead" ? "eager" : "lazy"}
              width="1920"
              height="1080"
            />
          </span>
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
export function HomeNewsSection({
  feed,
  title = "News",
  full = false,
}: {
  feed: HomeNewsFeed;
  title?: string;
  full?: boolean;
}) {
  if (
    !feed.lead &&
    !HOME_NEWS_CATEGORIES.some((c) => feed.categories[c.id]?.length)
  )
    return null;
  return (
    <section className="edSection edNews" id="news">
      {feed.lead && (
        <>
          <RowHeading title={title} href="/news#feature" />
          <div
            className={`edNewsLead${feed.side.length ? "" : " edSolo"}`}
            id="feature"
          >
            <StoryTile story={feed.lead} size="lead" />
            {feed.side.length > 0 && (
              <div className="edNewsLatest">
                {feed.side.slice(0, 4).map((story) => (
                  <StoryTile key={story.slug} story={story} size="side" />
                ))}
              </div>
            )}
          </div>
        </>
      )}
      {HOME_NEWS_CATEGORIES.filter(
        (c) => c.id !== "monday-muse" && feed.categories[c.id]?.length,
      ).map((c) => (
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
            {feed.categories[c.id].slice(0, full ? 50 : 3).map((story) => (
              <StoryTile key={story.slug} story={story} />
            ))}
          </div>
        </section>
      ))}
    </section>
  );
}
