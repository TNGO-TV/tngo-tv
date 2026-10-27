# T5-D Watch and Player

D1 resume records are viewer-scoped, bounded, rate limited and timestamp ordered. Continue watching rechecks current public film eligibility and excludes completed or revoked films. Films save on pause/end/page exit and periodically during play. The existing film reactions, captions and same-channel More films remain.

The real player passes native playback, resume, captions and pause-persistence checks at 390/1440/1920 with a local media fixture. Remote arrows leave the seek control vertically while preserving horizontal seeking; Back exits fullscreen even when the seek control is focused. Watch Story tap zones and Social vertical Story swipe use the existing queues and access checks.

| Surface | Figma | 390 | 1440 | 1920 |
| --- | --- | --- | --- | --- |
| Watch page | [82:13101 / 82:13426; phone on 11 App](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=82-13101) | [Phone](watch-390.png) | [Desktop](watch-1440.png) | [TV](watch-1920.png) |
| Player component | [82:13581 / 82:13791; phone on 11 App](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=82-13581) | [Phone](player-390.png) | [Desktop](player-1440.png) | [TV](player-1920.png) |

These player captures are component previews with a repository-owned local fixture; they are not live signed-Mux acceptance. `player-results.json` records actual browser behavior. Publication, identity, stale-event and rate-limit boundaries are tested separately against SQLite. Empty Watch media slots contain only the branded mark, without public dimension/title/label placeholders.

Migration: 0141_watch_film_progress.sql, journal-registered. Migration-order support is identical to B/E and preserves the complete historical chain. All 55 focused public-state/player/migration regression tests pass after updating the expected Continue watching row and the new public empty-tile policy. Final full verification is recorded on the PR.

Needs from thread 1: include/export and delete watch_film_progress and watch_progress_limits by SHA256("watch\n" + normalized viewer email), matching the existing Watch actions identity namespace. Only film IDs, positions/durations and timestamps are stored.

Needs from thread 2: pass an official-film captionsEndpoint for supplied .vtt files. Existing creator .vtt and HLS text tracks are already supported. Needs from thread 6: preserve branded Watch empty tiles during demo purge. No production, workflow, Odoo or secret changes.

`watch-results.json` records all four Watch sections retained with no horizontal overflow at all three sizes. These are local empty-catalogue captures, with an empty progress API response.

The HTTP boundary test uses the actual requireViewer/requireSameOrigin implementations and actual SQLite progress service. Anonymous and cross-origin writes fail before mutation, client-supplied viewer identifiers are ignored, viewer isolation holds, and oversized JSON is rejected. The hash namespace uses a newline separator, matching the existing Watch actions route.
