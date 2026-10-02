# Launch preparation: short-form discovery and selection readiness

Continues live v101. Owner explicitly asked for production launch preparation, not a demonstration site. Two fresh helpers implemented the discovery interface and independently audited/fixed publishing readiness; Central integrated API, queries, indexes, Studio and release.

Publication completed: v102, source commit `548bc937f3dc35751e89de64fdd378a8b632cec5`, succeeded on 2026-10-02. Exact saved-version and deployment identifiers are recorded in `evidence/SHORT-FORM-DISCOVERY/deployment.json`. The pre-release public catalogue reported 35 published/playable videos across four brands and zero eligible short-form videos; this is catalogue readiness, not end-to-end playback acceptance.

Delivered: /watch/short-form reads real approved database records across brands, with channel filtering, stable cursor pagination and a24-item page size. It uses permanent approved film links. Watch links to discovery and the portrait viewer links back. No invented films, metrics, likes or customer records. No public feature name was chosen.

The feed reuses the permanent film query/projection: verified active manufacturer, official authorship, latest approved editorial, explicit release, rights-cleared upload, signed ready Stream asset, current-provider trusted9:16 metadata and<=180second duration. Brand profile projection is resolved in one catalogue batch rather than once per film. Withdrawn profiles and excluded imported sources do not appear. A49-row lookahead and48-row maximum scan preserve cursor continuation even when filtered candidates fill an intermediate page. Responses have no provider IDs, private contact routes or signed playback credentials and use no-store.

A real launch defect was fixed: short-form selection previously could displace a visible selection before the replacement had cleared editorial/disclosure requirements, then disappear from the public page. Readiness now checks those requirements before save and in the atomic selection transaction. Studio distinguishes standard and short-form readiness and reports the remaining review requirement. Missing or concurrently changed approval cannot evict the existing selected video. Standard legacy videos and private format classification remain available.

Migration0043 adds discovery indexes only. Existingmedia rows and publication state are preserved. No remote brand content was uploaded, approved, selected or published by this task. Signed-in production ingest/review/playback remains a separate real-content acceptance step, not something established by mocked browser tests.

Validation: full cloud verifier,84test files, type-check, lint and production build passed. SQL tests cover60eligible records across three pages,50excluded candidates with continuation, all inherited playback exclusion gates, and withheld profiles. API tests cover validation, no-store, safe projection and failure redaction. Browser390/1440 covers actual discovery UI, filtered continuation, errors/retries, channel filters and Studio review gates. Evidence is in evidence/SHORT-FORM-DISCOVERY.

Production read-only baseline: Watch200; Brand Studio redirects anonymous users to sign-in; four public brand channels. Recent error-log query returned no events in its180-minute window (not proof of complete production health). Per-channel live content counts are saved separately. Publication receipt records the actual new release.

Next launch work: complete a real owner-approved portrait upload/review/playback receipt and resolve any content readiness gaps; continue Odoo membership/verification integration with the actual hosting/version inventory. No payment activation, blanket content release or social verification claim follows from this checkpoint.
