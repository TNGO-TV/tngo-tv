import Link from "../figma-layouts/visitor-navigation";
import { PublicImage } from "../editorial/public-image";
import { CalendarMonthFocus } from "./month-focus";
import { eventHasImage, type CalendarEvent } from "../../lib/domain/calendar";
import { RowHeading } from "../editorial/public-shell";
import { Placecard, TextPlaceholder } from "../home-sections/placecard";
import type { FigmaNodeIds } from "../home-sections/figma-node";
import "./calendar.css";

const EMPTY_EVENT_ROWS = 8;
const HOME_EVENT_ROWS = 5;

function CalendarFeaturePlacecard() {
  return (
    <div className="edCard edCalendarFeature edPlacecardCard" aria-hidden="true">
      <Placecard kind="image" />
      <TextPlaceholder as="span" text="Label" className="edLabel" />
      <TextPlaceholder as="h3" text="Title" className="edPlacecardText" />
      <TextPlaceholder as="span" text="Label" className="edMeta edPlacecardMetaText" />
    </div>
  );
}

function CalendarEventPlacecard({ index }: { index: number }) {
  return (
    <li key={`empty-event-${index}`} aria-hidden="true">
      <div className="edEventRow edEventRowPlacecard">
        <time className="edDate edDatePlacecard">
          <b>DD</b>
          <span>MON</span>
        </time>
        <span className="edEventText">
          <span className="edTextPlaceholder edPlacecardText" data-placeholder="text">
            Title
          </span>
          <span
            className="edTextPlaceholder edPlacecardText edPlacecardMetaText"
            data-placeholder="text"
          >
            Label
          </span>
        </span>
        <span className="edButton edOutline edEventDetails edEventDetailsPlacecard">Details</span>
      </div>
    </li>
  );
}

/** Sporting calendar. Never hidden: empty months keep the Figma feature and event-row placeholders. */
export function CalendarSection({
  events,
  full = false,
  month,
  figma,
  frame,
}: {
  events: readonly CalendarEvent[];
  full?: boolean;
  month?: string;
  figma?: FigmaNodeIds;
  frame?: React.ReactNode;
}) {
  if (frame !== undefined) return <>{frame}</>;
  const keepStructure = true;
  const feature = events.find(eventHasImage),
    year = (month ?? new Date().toISOString().slice(0, 7)).slice(0, 4);
  const showFeaturePlacecard = keepStructure && !feature;
  const showEventPlacecards = keepStructure && events.length === 0;
  return (
    <section
      className={`edSection edCalendar${full ? "" : " edCalendarHome"}`}
      id="sporting-calendar"
      data-figma-phone={figma?.[0]}
      data-figma-desktop={figma?.[1]}
      data-figma-tv={figma?.[2]}
    >
      {full ? (
        <>
          <Link prefetch={false} href="/calendar">
            Sporting calendar
          </Link>
          <h1>Sporting calendar</h1>
        </>
      ) : (
        <RowHeading title="Sporting calendar" href="/calendar" />
      )}
      <nav className="edTabs edMonthTabs" aria-label="Months">
        {(full
          ? Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`)
          : keepStructure && !events.length
            ? Array.from({ length: 3 }, (_, i) => {
                const d = new Date();
                d.setUTCDate(1);
                d.setUTCMonth(d.getUTCMonth() + i);
                return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
              })
            : [...new Set(events.map((e) => e.date.slice(0, 7)))].slice(0, 3)
        ).map((value, index) => (
          <Link
            prefetch={false}
            href={`/calendar?month=${value}`}
            key={value}
            aria-current={
              value === month || (!full && showEventPlacecards && index === 0) ? "page" : undefined
            }
          >
            {!full && showEventPlacecards
              ? "Month"
              : new Date(value + "-01T12:00:00Z").toLocaleDateString("en-GB", {
                  month: "short",
                  timeZone: "UTC",
                })}
          </Link>
        ))}
        {!full && (
          <Link prefetch={false} href="/calendar">
            All
          </Link>
        )}
      </nav>
      {full && <CalendarMonthFocus month={month} />}
      <div className={`edCalendarBody${feature || showFeaturePlacecard ? "" : " edNoFeature"}`}>
        {feature && (
          <Link
            prefetch={false}
            className="edCard edCalendarFeature"
            href={`/calendar/${feature.id}`}
          >
            <span className="edMedia">
              <PublicImage
                src={feature.image}
                srcSet={`${feature.image} 1x`}
                alt={feature.name}
                width="1920"
                height="1080"
                loading="lazy"
              />
            </span>
            <h2 className="edTwoLines">{feature.name}</h2>
            <p className="edMeta">
              {[feature.discipline, feature.location].filter(Boolean).join(" · ")}
            </p>
          </Link>
        )}
        {showFeaturePlacecard && <CalendarFeaturePlacecard />}
        {(events.length > 0 || showEventPlacecards) && (
          <ol className="edEventList">
            {events.map((e) => (
              <li key={e.id}>
                <Link prefetch={false} href={`/calendar/${e.id}`} className="edEventRow">
                  <time className="edDate" dateTime={e.date}>
                    <b>{e.date.slice(8, 10)}</b>
                    <span>
                      {new Date(e.date + "T12:00:00Z").toLocaleDateString("en-GB", {
                        month: "short",
                        timeZone: "UTC",
                      })}
                    </span>
                  </time>
                  <span className="edEventText">
                    <h3 className="edTwoLines">{e.name}</h3>
                    <span className="edMeta">
                      {[e.discipline, e.location].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="edButton edOutline edEventDetails">Details</span>
                </Link>
              </li>
            ))}
            {showEventPlacecards &&
              Array.from({ length: full ? EMPTY_EVENT_ROWS : HOME_EVENT_ROWS }, (_, i) => (
                <CalendarEventPlacecard key={i} index={i} />
              ))}
          </ol>
        )}
      </div>
    </section>
  );
}
