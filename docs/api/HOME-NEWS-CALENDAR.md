# Public Home, News and calendar contract for App

These are read-only adapters on the existing TNGO backend, added in PR #34. Paths are relative to the approved API origin. This document describes code, not a deployed or hosted-accepted API. Command coordinates integration and the owner alone releases. No App client should use `/api/studio/*` for public content.

## News classification — additive, existing response retained

`GET /api/v1/news` returns the existing JSON **array** of `NewsFeedItem`. Existing `limit` (default 10, service bounds 1–50), optional `series`, canonical article URLs, error/empty behavior and partner CORS remain unchanged. `GET /api/v1/news/latest` returns one item, or the existing 404 `NO_EDITION` error. Both now include:

```ts
type NewsSection = "feature" | "sport" | "brand-spotlight" | "industry-watch";
type NewsFeedItem = {
  slug: string;
  series: string;             // Existing source/series identity; NOT the section.
  section: NewsSection;       // Actual stored classification, normalized by newsSection().
  subCategory: string;       // Actual stored sub-category; absent/null becomes "".
  headline: string;
  blurb: string;
  leadStory: string;
  editionDate: string;
  url: string;
  image: { src: string; alt: string; credit: string } | null;
  publishedAt: string;
};
```

A missing, blank or unrecognized `section` falls back to `feature`, independently of `series`. Do not infer a new section from the series name. The Notion Approved import gate is unchanged; the article table is the existing public/imported read model. Source row IDs, draft bodies and shooting-day editorial linkage fields are not added to this feed. Existing image serialization is unchanged by this classification adapter. The Worker’s pre-existing opportunistic Approved Notion sync on News requests is also unchanged; the route handlers themselves read the public model. No live sync was invoked for this work.

## Homepage — additive public projection

`GET /api/v1/homepage` returns:

```ts
{
  content: HomepageContent;  // Exact existing publicHomepage() document, retained for compatibility.
  media: PublicHomeMedia[];
  events: PublicCalendarEvent[];
}

type PublicHomeMedia = {
  slot: string;
  muxPlaybackId: string | null;
  image: string | null;
  width: number;
  height: number;
  title: string;
  alt: string;
  href: string;              // "" when there is no owner-supplied destination.
};
```

The new Home layout uses `media` and `events`; retaining `content` is not permission to render old document defaults as replacement media. Media comes only from existing `home_media` records with `published=1`, through the same `publishedHomeMedia()` / `visibleHomeMedia()` gate as the website. Invalid geometry or absent records produce no substitute record. This adapter does not probe remote asset availability. Only the fields above are serialized; publication flags and future database/admin columns are not spread into responses. Unsupported image URLs or playback identifiers are omitted as null. A valid Mux identifier may be used with the existing playback/player integration; this adapter creates no signing authority or rights record.

Current slot identities and original aspect ratios:

- `hero` and `intro`: 16:9; `hero-phone`: 9:16.
- `channel-brands`, `channel-creators`, `channel-academy`, `channel-news`: 16:9.
- `films`: 16:9; `stories`: 9:16; `flares`: 4:5.
- `app-screen`: 390:844; `app-icon`: 1:1; `app-store`, `google-play`: 3:1.
- `opportunity-brands`, `opportunity-instructors`, `opportunity-creators`: 4:5.
- `academy-firearms-101`, `academy-skills-and-training`, `academy-gunsmith`, `academy-sport-shooting`, `academy-advanced-skills`: 16:9.

Select media **by slot identity**, not array position. Optional slots may be omitted independently. Ignore unknown future slots; never reinterpret the first store badge as an icon. Hide unavailable rows/slots; the approved static dark hero is the only specified no-picture hero state. Do not crop, letterbox, invent text or insert placeholder media.

`events` contains the next **up to five** published events, ordered by `date,id`, with start date on or after the current UTC date. It uses the same `listCalendarEvents({upcoming:true,limit:5})` service as the website. Events already started are not included in this upcoming projection. No default event seed is introduced.

## Calendar list

`GET /api/v1/calendar` returns `{events: PublicCalendarEvent[]}`.

| Query | Meaning |
|---|---|
| `month=YYYY-MM` | Optional exact month filter; months 01–12. Without it, all published dates are eligible. |
| `limit=1..100` | Optional integer; default 100. No unbounded list query. |
| `upcoming=true` or `upcoming=false` | Optional; default false. When true, include start dates on/after the current UTC date, intersected with `month` if supplied. |

Records are ordered by `date,id`. Invalid recognized parameters return 400 with `{error:"INVALID_MONTH"}`, `{error:"INVALID_LIMIT"}` or `{error:"INVALID_UPCOMING"}`. Unknown query parameters are ignored; `studio=true` or `published=0` cannot opt into private records. An empty result is `{events:[]}` with 200, never generated filler records.

The list, the detail route and Homepage `events` combine published Studio events with the confirmed schedule in `lib/domain/calendar-2027.ts`, which is the schedule the website's calendar shows. A published Studio event replaces a schedule entry that has the same ID.

## Calendar detail and shared event schema

`GET /api/v1/calendar/:id` returns `{event: PublicCalendarEvent}`. `id` is the existing lowercase event slug, 1–100 letters/digits/hyphens, beginning with a letter or digit. Missing, malformed and unpublished IDs all return 404 `{error:"EVENT_NOT_FOUND"}`.

```ts
type PublicCalendarEvent = {
  id: string;
  date: string;               // YYYY-MM-DD, no implied time or timezone conversion.
  name: string;
  discipline: string;
  location: string;
  image: string | null;
  imageWidth: number | null;
  imageHeight: number | null;
  link: string;               // Owner-supplied site path/HTTPS destination, or "".
  organizer: string;          // Organizer or series, or "".
  organizerLogo: string | null;
  dates: string;              // Organizer's wording, such as "Jan 8–10, 2027", or "".
  level: string;              // Organizer's status or level, or "".
};
```

The `events` and `event` envelopes use this same allowlist everywhere, including Homepage. The reader requires `published=1`; the projection also rejects unpublished records, invalid dates and non-public titles. The original image must meet the existing 16:9 event-photo gate. If not, all three image fields are null while the real event remains available. Unsafe destinations become `""`. Studio `version`, publication controls, actor identities, audit receipts and arbitrary extra database fields are never serialized. Event links inside TNGO are `/calendar/:id`; `link` is the supplied external/site destination, not an admin edit URL.

## Availability, caching and acceptance boundaries

Homepage and both calendar adapters send `Cache-Control: no-store` on success and errors so clients do not keep withdrawn content as a fresh response. Calendar withdrawal is checked on every list/detail request. Native clients should refresh and drop withdrawn records; no offline entitlement is granted. No new CORS origins or credential/security configuration is introduced.

A source/database failure returns 503 `{error:"HOMEPAGE_UNAVAILABLE"}` or `{error:"CALENDAR_UNAVAILABLE"}`, without internal details. Homepage is an atomic read: if any of its three source services fails, the response is 503 rather than a misleading partial/empty success. Successful legacy `content` remains byte-for-byte equivalent as a JSON value; errors retain the original Homepage error envelope. Required existing D1 migrations must be integrated/applied through the owner's authorized process; this change applies none.

There are no write handlers on these public routes. Owner add/edit/publish remains the existing Studio flow, outside this contract. Contract tests use isolated in-memory SQLite and a read-only D1 adapter: `tests/home-public-api.test.mjs`, with the existing News and calendar tests. They are not public sample content or a second backend.

Missing published Home/Spotlight media, owner-authenticated Studio acceptance, shared-shell/asset parity, populated performance and served-site acceptance remain held. New contracts do not establish live availability, exact-head CI approval or release readiness. Command alone resolves shared migration registrations during authorized integration; no workflow is edited or dispatched here.
