import { PublicAnchor } from "../visitor-navigation";
import { eventDirections, eventSchema, type CalendarEvent } from "../../lib/domain/calendar";
import { safeJsonLd } from "../../lib/domain/safe-json-ld";

export function CalendarSchema({ events }: { events: CalendarEvent[] }) {
  const data = { "@context": "https://schema.org", "@graph": events.map(eventSchema) };
  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(data) }} />
  );
}

export function EventLinks({ event }: { event: CalendarEvent }) {
  const directions = eventDirections(event);
  const eventIdentity = { entityId: event.id, entityName: event.name };
  return (
    <div className="flex flex-wrap gap-3">
      {event.link && (
        <PublicAnchor className="tv-btn-ghost" href={event.link} section="event_calendar">
          Official Match Information ↗
        </PublicAnchor>
      )}
      {event.organizerUrl && (
        <PublicAnchor
          className="tv-btn-ghost"
          href={event.organizerUrl}
          entityId={`event:${event.id}`}
          section="event_calendar"
          entityName={event.organizerName || undefined}
        >
          {event.organizerName || "Organizer website"} ↗
        </PublicAnchor>
      )}
      {event.registrationUrl && (
        <PublicAnchor
          className="tv-btn-lime"
          href={event.registrationUrl}
          section="event_calendar"
          linkType="event_registration"
          {...eventIdentity}
        >
          Register ↗
        </PublicAnchor>
      )}
      {directions && (
        <PublicAnchor
          className="tv-btn-ghost"
          href={directions}
          section="event_calendar"
          linkType="google_maps"
          {...eventIdentity}
        >
          Directions ↗
        </PublicAnchor>
      )}
    </div>
  );
}
