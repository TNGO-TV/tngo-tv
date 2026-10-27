# T5-A Social live data

The existing Social service reads and writes D1 for profiles, roles, feed, Flare drafts/images/tags, reactions, comments, reports, follows, blocks, notifications and onboarding. Stories use private R2 source and signed Mux playback; browser record/trim remains in the existing composer. Messages have no API.

Changes: timestamp + ID pagination with More, retry-safe Flare notifications, retained empty Stories/Flares sections, canonical New Flare entry and responsive empty tile counts.

Design references: [Feed phone 2:11](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=2-11), [desktop 2:12](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=2-12), [TV 18:305](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=18-305). Empty slots follow the newer night-run instruction: branded tile without dimensions or invented content.

Screenshots: `feed-{390,1440,1920}.png`, plus Create Flare, Create Story, Discover, Profile, Notifications, Comments, Bunker, Interests and Settings at those same widths. `screens.json` records horizontal overflow checks. API interception is local only; these captures prove layout, not a live account or provider journey. The browser script is `tests/browser/t5-social-night.mjs`.

SQLite integration tests: `social-night-feed.test.mjs` and existing `social-phase1.test.mjs` (8 passing). Existing community tests plus new tests: 9 passing, one ffmpeg-dependent metadata decoding test skipped because ffmpeg is absent. Pure WebP metadata rejection still passes.

Full verification results are recorded before readiness. No production reads/writes, provider calls, workflows or secrets were used.
