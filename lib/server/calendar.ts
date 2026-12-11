import { getD1 } from "../../db";
import { CalendarInputError, validateCalendarEvent, type CalendarEvent } from "../domain/calendar";
import { publicTitle } from "../domain/home-editorial";
const columns =
  "id,date,name,discipline,location,venue_name AS venueName,organizer_name AS organizerName,organizer_url AS organizerUrl,registration_url AS registrationUrl,image,image_width AS imageWidth,image_height AS imageHeight,link,published,version";
export async function listCalendarEvents(
  options: {
    month?: string;
    upcoming?: boolean;
    limit?: number;
    studio?: boolean;
  } = {},
): Promise<CalendarEvent[]> {
  const where: string[] = [],
    args: (string | number)[] = [];
  if (!options.studio) where.push("published=1");
  if (options.month && /^\d{4}-\d{2}$/.test(options.month)) {
    where.push("substr(date,1,7)=?");
    args.push(options.month);
  }
  if (options.upcoming) {
    where.push("date>=?");
    args.push(new Date().toISOString().slice(0, 10));
  }
  args.push(Math.min(500, Math.max(1, options.limit ?? 100)));
  const result = await getD1()
    .prepare(
      `SELECT ${columns} FROM events ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY date,id LIMIT ?`,
    )
    .bind(...args)
    .all<CalendarEvent>();
  return (result.results ?? []).filter((e) => options.studio || publicTitle(e.name));
}
export async function getCalendarEvent(id: string): Promise<CalendarEvent | null> {
  const row = await getD1()
    .prepare(`SELECT ${columns} FROM events WHERE id=? AND published=1`)
    .bind(id)
    .first<CalendarEvent>();
  return row && publicTitle(row.name) ? row : null;
}
export async function saveCalendarEvent(input: unknown, actor: string) {
  const e = validateCalendarEvent(input),
    db = getD1(),
    now = new Date().toISOString();
  const values = [
    e.date,
    e.name,
    e.discipline,
    e.location,
    e.venueName ?? null,
    e.organizerName ?? null,
    e.organizerUrl ?? null,
    e.registrationUrl ?? null,
    e.image,
    e.imageWidth,
    e.imageHeight,
    e.link,
    e.published,
    now,
    actor,
  ];
  const statement =
    e.expectedVersion === 0
      ? db
          .prepare(
            "INSERT OR IGNORE INTO events(date,name,discipline,location,venue_name,organizer_name,organizer_url,registration_url,image,image_width,image_height,link,published,updated_at,updated_by,id) VALUES(?,?,?,?,COALESCE(?,''),COALESCE(?,''),COALESCE(?,''),COALESCE(?,''),?,?,?,?,?,?,?,?) RETURNING id",
          )
          .bind(...values, e.id)
      : db
          .prepare(
            "UPDATE events SET date=?,name=?,discipline=?,location=?,venue_name=COALESCE(?,venue_name),organizer_name=COALESCE(?,organizer_name),organizer_url=COALESCE(?,organizer_url),registration_url=COALESCE(?,registration_url),image=?,image_width=?,image_height=?,link=?,published=?,updated_at=?,updated_by=?,version=version+1 WHERE id=? AND version=? RETURNING id",
          )
          .bind(...values, e.id, e.expectedVersion);
  const result = await db.batch([
    statement,
    db
      .prepare(
        "INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json,created_at) SELECT ?,'org_tngo',?,'calendar.save','event',?,?,?,? WHERE changes()=1",
      )
      .bind(
        `audit_${crypto.randomUUID()}`,
        actor,
        e.id,
        crypto.randomUUID(),
        JSON.stringify({
          published: e.published,
          fromVersion: e.expectedVersion,
        }),
        now,
      ),
  ]);
  if (result[0]?.results.length !== 1)
    throw new CalendarInputError("This event changed. Reload before saving.", 409);
  return listCalendarEvents({ studio: true });
}
