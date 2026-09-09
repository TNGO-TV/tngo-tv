# TNGO website walkthrough — 9 September 2026

The owner plans a website review about one hour after requesting preparation. The local preview includes the new Clerk and workspace work; the public site remains on Version 55. Do not present the local changes as already published.

## Review order

1. Homepage: navigation, Watch, content categories, Academy entry, creators, brands, shooting sports and events. Check actual content and mobile layout together during the walkthrough.
2. Academy: overview, Firearms 101, class titles, course descriptions, instructor attribution and the intended placement of each trailer.
3. Account: finish the deferred owner registration, verify the exact Clerk subject, then establish owner access. Check sign-out and return sign-in. Confirm role-specific workspace links.
4. Course Studio: course organisation, modules, lessons, permissions and the trailer integration gap below.
5. Channel Studio: official brand/instructor identity, upload destination, media rights and publication review.
6. Operations: intake, processing health, media review and the new Accounts & access inventory. Review the fresh-start reset before executing it.
7. Playback: use the actual trailers for audio, image, aspect-ratio, seeking and startup checks. Measure real playback separately from page availability. Include a South African connection and an international connection when available.

## Four-trailer intake

| Slot | Class title supplied by owner | File location | Upload status |
| --- | --- | --- | --- |
| 1 | Reloading - Beginner | Pending | Not uploaded |
| 2 | Get PRS Ready | Pending | Not uploaded |
| 3 | Be Prepared: Protecting Your Castle | Pending | Not uploaded |
| 4 | Firearms 101: Safe Storage; Responsible Ownership; Critical Gun Care | Pending; confirm combined trailer versus separate videos | Not uploaded |

Confirm the owning instructor/channel and exact course for every file. Preserve the source filenames, original quality and orientation. Record duration, dimensions, bytes and checksum after the actual files are available. Obtain the real rights/disclosure details during intake; do not invent them. Upload privately, wait for processing, preview, then seek the applicable content-publication approval. A trailer is promotional course media, not a lesson or proof that the full course is ready.

## Trailer integration finding

The current schema has `academy_courses.trailer_asset_id`, and course submission/review checks validate an attached trailer's ready state and signed-playback policy. However, the course editing API and Course Studio do not expose trailer assignment, and the public course page currently displays cover art without a trailer player. Existing channel/owner upload flows can ingest video; they do not complete course-trailer attachment or public course playback by themselves.

Before presenting the trailers on course pages, implement assignment with course/channel permissions and version checks, enforce ready media and rights/publication rules, and provide playback through the existing signed-media service. Do not work around this by publishing an unrelated official channel item, embedding a Drive link, or treating the trailer as a lesson. The files and class mapping are still pending; no upload or trailer integration has been claimed complete.

## Availability check

Local HTTP checks on 9 September returned 200 for `/`, `/academy`, `/academy/firearms-101`, `/manufacturers`, `/manufacturers/hardy-rifles`, `/tv`, `/activate`, `/sign-in`, `/sign-up` and `/account`. Signed-out requests to `/academy/library`, `/studio`, `/studio/accounts`, `/studio/processing`, `/studio/intake`, `/studio/media-review`, `/channel-studio` and `/course-studio` returned 307 redirects.

These checks confirm route availability and sign-in boundaries only. They do not certify signed-in workflows, trailer playback, visual layout, live provider settings or production latency. The prior source verifier passed all 35 test files.
