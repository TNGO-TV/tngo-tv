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
import { TextPlaceholder } from "./home-sections/placecard";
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
  ["films", "Films", "/watch", "film"],
  ["stories", "Stories", "/watch/short-form", "story"],
  ["flares", "Flares", "/watch?tab=flares#watch-flares", "flare"],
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
  ["app-icon", "appIcon"],
  ["app-store", "storeBadge"],
  ["google-play", "storeBadge"],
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
    <div id="ed-surface" data-figma-phone="78:560" data-figma-desktop="77:457" data-figma-tv="75:4246">
      <EditorialHeader active="Home" figma={["78:561", "77:458", "116:11872"]} />
      <main
        className="edPage edHome"
        id="top"
        data-preview={preview || undefined}
      >
        <h1 className="edHidden">TNGO TV</h1>
        <section className="edHomeHero" aria-label="TNGO" data-figma-phone="78:567" data-figma-desktop="77:485" data-figma-tv="116:11899">
          <SlotMedia
            item={hero}
            kind="film"
            className="edDesktopHero"
          />
          <SlotMedia
            item={phoneHero}
            kind="story"
            className="edPhoneHero"
          />
          <div className="edHomeHeroCopy" data-figma-phone="78:569" data-figma-desktop="77:487" data-figma-tv="116:11901">
            {hero?.title ? <h2>{hero.title}</h2> : <><TextPlaceholder as="h2" text="Headline" figma={["78:570", "77:488", "116:11902"]} /><TextPlaceholder text="Label" figma={["78:571", "77:489", "116:11903"]} /></>}
            <div className="edHomeActions" data-figma-phone="78:572" data-figma-desktop="77:490" data-figma-tv="116:11904">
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
        <section className="edSection edHomeIntro" id="about" data-figma-phone="78:577" data-figma-desktop="77:495" data-figma-tv="116:11909">
          <div>
            <span className="edLabel" data-figma-phone="78:578" data-figma-desktop="77:498" data-figma-tv="116:11912">About TNGO</span>
            {intro?.title ? <h2>{intro.title}</h2> : <><TextPlaceholder as="h2" text="Headline" figma={["78:579", "77:499", "116:11913"]} /><TextPlaceholder text="Label" figma={["78:580", "77:500", "116:11914"]} /></>}
            <Link
              prefetch={false}
              className="edButton edOutline"
              href="/watch"
            >
              About TNGO
            </Link>
          </div>
          <SlotMedia item={intro} kind="film" figma={{media: ["78:581", "77:503", "116:11916"], caption: ["78:582", "77:504", "116:11917"], chip: ["80:5891", "80:5757", "116:11918"], chipText: ["I80:5891;80:94", "I80:5757;80:94", "I116:11918;80:94"]}} />
        </section>
        <section className="edSection" id="channels" data-figma-phone="78:585" data-figma-desktop="77:505" data-figma-tv="116:11920">
          <span className="edLabel">Channels</span>
          <TextPlaceholder as="h2" text="Headline" />
          <div className="edGrid edHomeChannels">
            {channels.map(([id, title, href]) => (
              <article className="edCard" key={id}>
                <SlotMedia
                  item={get(`channel-${id}`)}
                  kind="image"
                />
                <h2>{title}</h2>
                <TextPlaceholder text="Label" />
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
        <section className="edSection" id="how-it-works" data-figma-phone="78:617" data-figma-desktop="77:537" data-figma-tv="116:11956">
          <span className="edLabel">How it works</span>
          <TextPlaceholder as="h2" text="Headline" />
          <div className="edGrid edHomeFormats">
            {formats.map(([id, title, href, kind]) => (
              <Link
                prefetch={false}
                className={`edCard edHomeFormat-${id}`}
                key={id}
                href={href}
              >
                <SlotMedia
                  item={get(id)}
                  kind={kind}
                />
                <h2>{title}</h2>
                <TextPlaceholder text="Label" />
              </Link>
            ))}
          </div>
        </section>
        <section className="edSection edHomeApp" id="flares-app" data-figma-phone="78:635" data-figma-desktop="77:556" data-figma-tv="116:11978">
          <SlotMedia
            item={screen}
            kind="phone"
            className="edAppScreen"
          />
          <div>
            <span className="edLabel">Flares</span>
            {screen?.title ? <h2>{screen.title}</h2> : <><TextPlaceholder as="h2" text="Headline" /><TextPlaceholder text="Label" /></>}
            <div className="edHomeActions edFlareActions">
              {["Hit", "Miss", "Flip", "Bunker"].map((label) => (
                <Link
                  prefetch={false}
                  href="/watch?tab=flares#watch-flares"
                  key={label}
                  className="edFlareAction"
                >
                  <span className="edFlareActionTitle">{label}</span>
                  <TextPlaceholder as="span" text="Label" />
                </Link>
              ))}
            </div>
            <div className="edAppBadges">
              {appBadges.map(([slot, kind]) => {
                const m = get(slot);
                if (m?.href) {
                  return (
                    <a key={slot} href={m.href} data-slot={slot}>
                      <SlotMedia item={m} kind={kind} />
                    </a>
                  );
                }
                return (
                  <span key={slot} data-slot={slot} data-placecard="true">
                    <SlotMedia kind={kind} />
                  </span>
                );
              })}
            </div>
          </div>
        </section>
        <HomeNewsSection feed={news ?? emptyHomeNewsFeed()} figma={["78:661", "77:584", "116:12010"]} />
        <CalendarSection events={events.slice(0, 5)} figma={["80:5947", "80:5813", "116:12141"]} />
        <section className="edSection" id="opportunities" data-figma-phone="78:767" data-figma-desktop="77:692" data-figma-tv="116:12207">
          <span className="edLabel">Work with TNGO</span>
          <TextPlaceholder as="h2" text="Headline" />
          <div className="edGrid">
            {opportunities.map(([id, title, label, href]) => (
              <article className="edCard edOpportunity" key={id}>
                <SlotMedia
                  item={get(`opportunity-${id}`)}
                  kind="portrait"
                />
                <h2>{title}</h2>
                <TextPlaceholder text="Label" />
                <ul className="edWorkPoints">{[1, 2, 3].map(n => <li key={n}><TextPlaceholder as="span" text="Label" /></li>)}</ul>
                <Link prefetch={false} className="edButton" href={href}>
                  {label}
                </Link>
              </article>
            ))}
          </div>
        </section>
        <section className="edSection" id="academy" data-figma-phone="78:801" data-figma-desktop="77:729" data-figma-tv="116:12247">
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
                  kind="image"
                />
                <h3>{title}</h3>
              </Link>
            ))}
          </div>
        </section>
        <section className="edSection edJoin" data-figma-phone="78:830" data-figma-desktop="77:758" data-figma-tv="116:12280">
          <TextPlaceholder as="h2" text="Headline" />
          <Link prefetch={false} className="edButton" href="/sign-up">
            Join TNGO
          </Link>
        </section>
      </main>
      <EditorialFooter home figma={["78:834", "77:762", "116:12284"]} />
      <HomeBottomNav />
      <EditorialTvNavigation />
    </div>
  );
}
