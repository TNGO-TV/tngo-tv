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
import { SlotMedia } from "./home-sections/placecard";
import "./home-sections/home-approved.css";
import "./watch/watch.css";

const channels = [
  ["brands", "Brands", "/brands"],
  ["creators", "Creators", "/creators"],
  ["academy", "Academy", "/academy"],
  ["news", "News", "/news"],
] as const;
const formats = [
  ["films", "Films", "/watch", "16 / 9", "16:9"],
  ["stories", "Stories", "/watch/short-form", "9 / 16", "9:16"],
  ["flares", "Flares", "/watch?format=flares", "4 / 5", "4:5"],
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
const appBadges = [
  ["app-icon", "1 / 1", "1:1"],
  ["app-store", "3 / 1", "3:1"],
  ["google-play", "3 / 1", "3:1"],
] as const;

/**
 * Owner masters 77:457 / 78:560 / 75:4246.
 * Empty D1 slots render neutral Figma placecards so structure stays walkable;
 * published media still fills its slot when present.
 */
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
          <SlotMedia
            item={hero}
            aspect="16 / 9"
            className="edDesktopHero"
            label="16:9"
          />
          <SlotMedia
            item={phoneHero}
            aspect="9 / 16"
            className="edPhoneHero"
            label="9:16"
          />
          <div className="edHomeHeroCopy">
            {hero?.title ? <h2>{hero.title}</h2> : null}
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
        <section className="edSection edHomeIntro" id="about">
          <div>
            <span className="edLabel">About TNGO</span>
            {intro?.title ? <h2>{intro.title}</h2> : null}
            <Link
              prefetch={false}
              className="edButton edOutline"
              href="/watch"
            >
              About TNGO
            </Link>
          </div>
          <SlotMedia item={intro} aspect="16 / 9" label="16:9" />
        </section>
        <section className="edSection" id="channels">
          <span className="edLabel">Channels</span>
          <div className="edGrid edHomeChannels">
            {channels.map(([id, title, href]) => (
              <article className="edCard" key={id}>
                <SlotMedia
                  item={get(`channel-${id}`)}
                  aspect="16 / 9"
                  label="16:9"
                />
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
        <section className="edSection" id="how-it-works">
          <span className="edLabel">How it works</span>
          <div className="edGrid edHomeFormats">
            {formats.map(([id, title, href, aspect, label]) => (
              <Link
                prefetch={false}
                className={`edCard edHomeFormat-${id}`}
                key={id}
                href={href}
              >
                <SlotMedia
                  item={get(id)}
                  aspect={aspect}
                  label={label}
                />
                <h2>{title}</h2>
              </Link>
            ))}
          </div>
        </section>
        <section className="edSection edHomeApp" id="flares-app">
          <SlotMedia
            item={screen}
            aspect="390 / 844"
            className="edAppScreen"
            label="390×844"
          />
          <div>
            <span className="edLabel">Flares</span>
            {screen?.title ? <h2>{screen.title}</h2> : null}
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
              {appBadges.map(([slot, aspect, label]) => {
                const m = get(slot);
                if (m?.href) {
                  return (
                    <a key={slot} href={m.href} data-slot={slot}>
                      <SlotMedia item={m} aspect={aspect} label={label} />
                    </a>
                  );
                }
                return (
                  <span key={slot} data-slot={slot} data-placecard="true">
                    <SlotMedia aspect={aspect} label={label} />
                  </span>
                );
              })}
            </div>
          </div>
        </section>
        <HomeNewsSection feed={news ?? emptyHomeNewsFeed()} placecards />
        <CalendarSection events={events.slice(0, 5)} placecards />
        <section className="edSection" id="opportunities">
          <span className="edLabel">Work with TNGO</span>
          <div className="edGrid">
            {opportunities.map(([id, title, label, href]) => (
              <article className="edCard edOpportunity" key={id}>
                <SlotMedia
                  item={get(`opportunity-${id}`)}
                  aspect="4 / 5"
                  label="4:5"
                />
                <h2>{title}</h2>
                <Link prefetch={false} className="edButton" href={href}>
                  {label}
                </Link>
              </article>
            ))}
          </div>
        </section>
        <section className="edSection" id="academy">
          <RowHeading title="Academy" href="/academy" />
          <div className="edGrid edHomeAcademy">
            {academy.map(([id, title]) => (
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
                <SlotMedia
                  item={get(`academy-${id}`)}
                  aspect="16 / 9"
                  label="16:9"
                />
                <h3>{title}</h3>
              </Link>
            ))}
          </div>
        </section>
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
