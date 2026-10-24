import Link from "next/link";
import {
  academyChannelBySlug,
  academyChannelPath,
} from "../lib/domain/academy-layout";
import { EditorialTvNavigation } from "./editorial/tv-navigation";
import { HomeBottomNav } from "./editorial/home-bottom-nav";
import type { HomepageContent } from "../lib/domain/homepage";
import {
  visibleHomeMedia,
  type HomeMediaRecord,
} from "../lib/domain/home-editorial";
import { emptyHomeNewsFeed, type HomeNewsFeed } from "../lib/domain/home-news";
import type { CalendarEvent } from "../lib/domain/calendar";
import {
  EditorialHeader,
  EditorialFooter,
  RowHeading,
} from "./editorial/public-shell";
import { HomeNewsSection } from "./home-sections/home-news-section";
import { CalendarSection } from "./calendar/calendar-ui";
import { FilmPlayer } from "./watch/film-player";
import "./home-sections/home-approved.css";
import "./watch/watch.css";

function Media({
  item,
  className = "",
}: {
  item: HomeMediaRecord;
  className?: string;
}) {
  return (
    <div className={`edMedia ${className}`}>
      {item.muxPlaybackId ? (
        <FilmPlayer
          title={item.title || "TNGO"}
          src={`https://stream.mux.com/${item.muxPlaybackId}.m3u8`}
          poster={item.image || undefined}
        />
      ) : (
        item.image && (
          <img
            src={item.image}
            alt={item.alt}
            width={item.width}
            height={item.height}
            loading={item.slot === "hero" ? "eager" : "lazy"}
            fetchPriority={item.slot === "hero" ? "high" : undefined}
          />
        )
      )}
    </div>
  );
}
const channels = [
  ["brands", "Brands", "/brands"],
  ["creators", "Creators", "/creators"],
  ["academy", "Academy", "/academy"],
  ["news", "News", "/news"],
] as const;
const formats = [
  ["films", "Films", "/watch"],
  ["stories", "Stories", "/watch/short-form"],
  ["flares", "Flares", "/watch?format=flares"],
] as const;
const opportunities = [
  ["brands", "For Brands", "Partner with TNGO", "/advertise"],
  ["instructors", "For Instructors", "Teach on TNGO", "/academy/teach"],
  ["creators", "For Creators", "Become a creator", "/creators/sign-up"],
] as const;
const academy = [
  ["firearms-101", "Firearms 101"],
  ["skills-and-training", "Skills and Training"],
  ["gunsmith", "Gunsmith"],
  ["sport-shooting", "Sport Shooting"],
  ["advanced-skills", "Advanced Skills"],
] as const;
/** Owner masters 77:457 / 78:560; missing published media hides that section, never a substitute tile. */
export function HomepageView({
  media = [],
  news,
  events = [],
  preview = false,
}: {
  content: HomepageContent;
  media?: readonly HomeMediaRecord[];
  news?: HomeNewsFeed;
  events?: readonly CalendarEvent[];
  preview?: boolean;
}) {
  const approved = visibleHomeMedia(media),
    get = (slot: string) => approved.find((m) => m.slot === slot),
    hero = get("hero"),
    phoneHero = get("hero-phone"),
    intro = get("intro"),
    screen = get("app-screen");
  const channelCards = channels.filter(([id]) => get(`channel-${id}`)),
    formatCards = formats.filter(([id]) => get(id)),
    offers = opportunities.filter(([id]) => get(`opportunity-${id}`)),
    courses = academy.filter(([id]) => get(`academy-${id}`));
  return (
    <div id="ed-surface">
      <EditorialHeader active="Home" />
      <main
        className="edPage edHome"
        id="top"
        data-preview={preview || undefined}
      >
        <h1 className="edHidden">TNGO TV</h1>
        <section className="edHomeHero" aria-label="TNGO">
          {hero && <Media item={hero} className="edDesktopHero" />}
          {phoneHero && <Media item={phoneHero} className="edPhoneHero" />}
          <div className="edHomeHeroCopy">
            {hero?.title && <h2>{hero.title}</h2>}
            <div className="edHomeActions">
              <Link prefetch={false} className="edButton" href="/sign-up">
                Join TNGO
              </Link>
              <Link
                prefetch={false}
                className="edButton edOutline"
                href="/watch"
              >
                Watch
              </Link>
            </div>
          </div>
        </section>
        {intro && (
          <section className="edSection edHomeIntro" id="about">
            <div>
              <span className="edLabel">About TNGO</span>
              {intro.title && <h2>{intro.title}</h2>}
              <Link
                prefetch={false}
                className="edButton edOutline"
                href="/watch"
              >
                About TNGO
              </Link>
            </div>
            <Media item={intro} />
          </section>
        )}
        {channelCards.length > 0 && (
          <section className="edSection" id="channels">
            <span className="edLabel">Channels</span>
            <div className="edGrid edHomeChannels">
              {channelCards.map(([id, title, href]) => (
                <article className="edCard" key={id}>
                  <Media item={get(`channel-${id}`)!} />
                  <h2>{title}</h2>
                  <Link
                    prefetch={false}
                    className="edButton edOutline"
                    href={href}
                  >
                    Explore
                  </Link>
                </article>
              ))}
            </div>
          </section>
        )}
        {formatCards.length > 0 && (
          <section className="edSection" id="how-it-works">
            <span className="edLabel">How it works</span>
            <div className="edGrid edHomeFormats">
              {formatCards.map(([id, title, href]) => (
                <Link
                  prefetch={false}
                  className={`edCard edHomeFormat-${id}`}
                  key={id}
                  href={href}
                >
                  <Media item={get(id)!} />
                  <h2>{title}</h2>
                </Link>
              ))}
            </div>
          </section>
        )}
        {screen && (
          <section className="edSection edHomeApp" id="flares-app">
            <Media item={screen} className="edAppScreen" />
            <div>
              <span className="edLabel">Flares</span>
              {screen.title && <h2>{screen.title}</h2>}
              <div className="edHomeActions edFlareActions">
                {["Hit", "Miss", "Flip", "Bunker"].map((label) => (
                  <Link
                    prefetch={false}
                    href="/watch?format=flares"
                    key={label}
                    className="edFlareAction"
                  >
                    {label}
                  </Link>
                ))}
              </div>
              <div className="edAppBadges">
                {["app-icon", "app-store", "google-play"].map((slot) => {
                  const m = get(slot);
                  return m && m.href ? (
                    <a key={slot} href={m.href} data-slot={slot}>
                      <Media item={m} />
                    </a>
                  ) : null;
                })}
              </div>
            </div>
          </section>
        )}
        <HomeNewsSection feed={news ?? emptyHomeNewsFeed()} />
        <CalendarSection events={events.slice(0, 5)} />
        {offers.length > 0 && (
          <section className="edSection" id="opportunities">
            <span className="edLabel">Work with TNGO</span>
            <div className="edGrid">
              {offers.map(([id, title, label, href]) => (
                <article className="edCard edOpportunity" key={id}>
                  <Media item={get(`opportunity-${id}`)!} />
                  <h2>{title}</h2>
                  <Link prefetch={false} className="edButton" href={href}>
                    {label}
                  </Link>
                </article>
              ))}
            </div>
          </section>
        )}
        {courses.length > 0 && (
          <section className="edSection" id="academy">
            <RowHeading title="Academy" href="/academy" />
            <div className="edGrid edHomeAcademy">
              {courses.map(([id, title]) => (
                <Link
                  prefetch={false}
                  className="edCard"
                  key={id}
                  href={
                    academyChannelBySlug(id)
                      ? academyChannelPath(id)
                      : "/academy"
                  }
                >
                  <Media item={get(`academy-${id}`)!} />
                  <h3>{title}</h3>
                </Link>
              ))}
            </div>
          </section>
        )}
        <section className="edSection edJoin">
          <Link prefetch={false} className="edButton" href="/sign-up">
            Join TNGO
          </Link>
        </section>
      </main>
      <EditorialFooter home />
      <HomeBottomNav />
      <EditorialTvNavigation />
    </div>
  );
}
