import { EditorialTvNavigation } from "../../editorial/tv-navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getCalendarEvent,
  listCalendarEvents,
} from "../../../lib/server/calendar";
import { eventHasImage } from "../../../lib/domain/calendar";
import {
  EditorialHeader,
  EditorialFooter,
  RowHeading,
} from "../../editorial/public-shell";
import "../calendar.css";
type Props = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const e = await getCalendarEvent((await params).id).catch(() => null);
  return { title: e ? `${e.name} | TNGO TV` : "Sporting calendar | TNGO TV" };
}
export default async function EventPage({ params }: Props) {
  const event = await getCalendarEvent((await params).id).catch(() => null);
  if (!event) notFound();
  const related = (
    await listCalendarEvents({ upcoming: true, limit: 4 }).catch(() => [])
  )
    .filter((e) => e.id !== event.id)
    .slice(0, 3);
  return (
    <div id="ed-surface">
      <EditorialHeader />
      <main className="edPage edArticlePage">
        <article className="edSection edArticle">
          <Link prefetch={false} href="/calendar">
            Sporting calendar
          </Link>
          <h1>{event.name}</h1>
          <time className="edMeta" dateTime={event.date}>
            {new Date(event.date + "T12:00:00Z").toLocaleDateString("en-GB", {
              day: "numeric",
              month: "long",
              year: "numeric",
              timeZone: "UTC",
            })}
          </time>
          {eventHasImage(event) && (
            <span className="edMedia">
              <img
                src={event.image}
                alt={event.name}
                width="1920"
                height="1080"
                fetchPriority="high"
              />
            </span>
          )}
          <dl className="edEventMeta">
            <div>
              <dt>Date</dt>
              <dd>{event.date}</dd>
            </div>
            {event.location && (
              <div>
                <dt>Location</dt>
                <dd>{event.location}</dd>
              </div>
            )}
            {event.discipline && (
              <div>
                <dt>Discipline</dt>
                <dd>{event.discipline}</dd>
              </div>
            )}
          </dl>
          {event.link && (
            <a
              className="edButton"
              href={event.link}
              rel="noopener"
              target="_blank"
            >
              Details
            </a>
          )}
        </article>
        {related.length > 0 && (
          <section className="edSection">
            <RowHeading title="Related events" href="/calendar" />
            <div className="edGrid">
              {related.map((e) => (
                <Link
                  prefetch={false}
                  className="edCard"
                  key={e.id}
                  href={`/calendar/${e.id}`}
                >
                  {eventHasImage(e) && (
                    <span className="edMedia">
                      <img
                        src={e.image}
                        alt={e.name}
                        width="1920"
                        height="1080"
                        loading="lazy"
                      />
                    </span>
                  )}
                  <h3>{e.name}</h3>
                  <time className="edMeta" dateTime={e.date}>
                    {e.date}
                  </time>
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>
      <EditorialFooter />
      <EditorialTvNavigation />
    </div>
  );
}
