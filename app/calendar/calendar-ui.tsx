import Link from "next/link";
import { CalendarMonthFocus } from "./month-focus";
import { eventHasImage, type CalendarEvent } from "../../lib/domain/calendar";
import { RowHeading } from "../editorial/public-shell";
import "./calendar.css";
export function CalendarSection({
  events,
  full = false,
  month,
}: {
  events: readonly CalendarEvent[];
  full?: boolean;
  month?: string;
}) {
  if (!full && !events.length) return null;
  const feature = events.find(eventHasImage),
    year = (month ?? new Date().toISOString().slice(0, 7)).slice(0, 4);
  return (
    <section className="edSection edCalendar" id="sporting-calendar">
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
          ? Array.from(
              { length: 12 },
              (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`,
            )
          : [...new Set(events.map((e) => e.date.slice(0, 7)))].slice(0, 3)
        ).map((value) => (
          <Link
            prefetch={false}
            href={`/calendar?month=${value}`}
            key={value}
            aria-current={value === month ? "page" : undefined}
          >
            {new Date(value + "-01T12:00:00Z").toLocaleDateString("en-GB", {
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
      <div className={`edCalendarBody${feature ? "" : " edNoFeature"}`}>
        {feature && (
          <Link
            prefetch={false}
            className="edCard edCalendarFeature"
            href={`/calendar/${feature.id}`}
          >
            <span className="edMedia">
              <img
                src={feature.image}
                alt={feature.name}
                width="1920"
                height="1080"
                loading="lazy"
              />
            </span>
            <h2 className="edTwoLines">{feature.name}</h2>
            <p className="edMeta">
              {[feature.discipline, feature.location]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </Link>
        )}
        {events.length > 0 && (
          <ol className="edEventList">
            {events.map((e) => (
              <li key={e.id}>
                <Link
                  prefetch={false}
                  href={`/calendar/${e.id}`}
                  className="edEventRow"
                >
                  <time className="edDate" dateTime={e.date}>
                    <b>{e.date.slice(8, 10)}</b>
                    <span>
                      {new Date(e.date + "T12:00:00Z").toLocaleDateString(
                        "en-GB",
                        { month: "short", timeZone: "UTC" },
                      )}
                    </span>
                  </time>
                  <span className="edEventText">
                    <h3 className="edTwoLines">{e.name}</h3>
                    <span className="edMeta">
                      {[e.discipline, e.location].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="edButton edOutline edEventDetails">
                    Details
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
