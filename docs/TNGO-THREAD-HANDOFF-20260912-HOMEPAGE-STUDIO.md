# TNGO homepage news, events and owner editing

Supersedes the prepared release in `TNGO-THREAD-HANDOFF-20260912-HOME-CONTINUATION.md`. This is the existing TNGO application and Site, not a replacement.

## Delivered

- Retained the accepted people-led hero and single Brands gateway. Added a photographic editorial news feature with linked source stories and a live/upcoming event calendar.
- Added owner-only `/studio/homepage`, reachable from Studio. Edit all homepage sections: headings, copy, buttons, image uploads/credits, stories, event dates/locations/viewing links, show/hide and order. Existing media and broadcast workspaces continue to manage video and streams.
- Private draft saves, unsaved draft preview, explicit publication of the saved edition and optimistic concurrency. A separate publish action requires source/rights and edition review confirmations. Server-side rendering reads only the published edition. A known public default remains available if D1 is unavailable.
- `homepage_documents` stores one TNGO draft and published document. Versioned mutations and audits share one D1 transaction. New migration: `drizzle/0032_homepage_content.sql`. No production migration applied during development.
- Images reuse the existing owner-only validated PNG/JPEG/WebP upload and R2 storage. Uploaded draft images are private; the public image endpoint checks that the asset remains in a published, visible section on every request. Uploaded images use no-store responses so hiding/removing the image revokes subsequent public access.
- Event listings are clearly external. A TNGO live badge requires an owner-selected running broadcast, a destination and an explicit UTC expiry. Expired badges become “Broadcast ended”; no stream is invented or started by adding an event.
- Public default data does not perform random generation during Worker global initialisation. Requests cannot inject unsupported sections, unsafe links, invalid dates or wrong media types.

## Selected editorial sources

Selected edition: 12 September 2026. These are links and short original summaries, not an automatically syndicated feed or TNGO-authored reporting.

- ISSF LA28 qualification, 10 September: https://www.issf-sports.org/news/5191
- ISSF Doha championship, 12 September: https://www.issf-sports.org/news/5192
- ISSF Gianluca Dapelo interview, 11 September: https://www.issf-sports.org/news/5214
- ISSF calendar: https://www.issf-sports.org/competitions
- Listed events: Doha World Championship, 1–14 November 2026; Porpetto Junior World Cup Shotgun, 12–20 September 2026. These are organiser listings, not announced TNGO streams.

New photo: `public/editorial/rio-2016-womens-air-rifle.jpg`, 800×557. Actual women's 10m air rifle at Rio 2016, photographer Javid Nikpour / Tasnim News Agency, CC BY 4.0. Original photographer strip retained; visible caption identifies this as archive photography, not LA28/Doha coverage.

Source: https://commons.wikimedia.org/wiki/File:Shooting_at_the_2016_Summer_Olympics_%E2%80%93_Women%27s_10_metre_air_rifle_17.jpg

License: https://creativecommons.org/licenses/by/4.0/

Existing Carbon Hunter and IPSC 2017 photography retain their provenance and labels. No fabricated brand, athlete or event media.

## Verification and evidence

- `node scripts/cloud-verify.mjs`: Passed Site identity, typecheck, lint, production build and all 42 test files (including six new homepage integration checks). Latest log `/tmp/tngo-home-final-verify.log`.
- `tests/homepage.integration.test.mjs`: real complete SQLite migration chain and transactional D1 adapter; draft privacy, explicit publication, version conflicts, atomic audit rollback, validation, owner API authorization boundary, live expiry and published image visibility. Owner authentication helper is stubbed for the route boundary test; its existing repository coverage remains in the full suite.
- `scripts/acceptance/media-home.mjs`: actual local public app at 1440px/390px, 200% text, age acceptance, image decoding, one Brands gateway, all three Academy journeys, disclosures and Carbon Hunter playback.
- `scripts/acceptance/homepage-editor.mjs`: real editor component in an isolated browser with mocked owner API and site header. Checks private save, editing an event, unsaved preview without age overlay, explicit publish and mobile overflow. This does not claim production-owner authentication or production D1/R2 writes.
- Saved visual evidence and browser result JSON: `docs/evidence/20260912/homepage-news-events/`.

## Publication boundary

**Not deployed. Version 71 remains the last confirmed live release.** Automatic approval review previously rejected the source push because it treated the user's earlier “publish” as specific to Version 71 and required explicit authorization for the newer release. The subsequent requests authorize development; do not bypass that block. No new push/deploy attempt has been made.

Once this exact release is approved, use the existing supported Sites source workflow with the current validated source and its new D1 migration. Preserve `.openai/hosting.json`, D1 `DB`, R2 `BUCKET` and the existing domain. Synchronize the native checkout to the latest complete source and validate the source match before pushing, saving and deploying. Verify the migration and public/default rendering, then owner draft/save/preview/publish and uploaded-image visibility against the deployed service.

The older `/tmp/tngo-media-home-release.tar.gz` and native checkout commit `c3fc5dc29b2941942659fad9c6f07297268ffe0c` are stale and must not be published.
