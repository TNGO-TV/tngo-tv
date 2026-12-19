# Broadcast typography and homepage evidence

Working branch: `work/tngo-broadcast-type-home-polish`.
Base: `be1b8897c6497e8011c9a4c7ab7a1cb51437c708` (verified against remote `main`).

`before/` contains captures from the unchanged main production build at 1440×900 and 390×844. `after/` contains captures from the local built Worker. These are development acceptance evidence, not a deployment or live-site verification.

Implemented in the assigned files:

- Self-hosted Barlow Condensed 600/700/800 and Barlow 400/500/600/700, with Latin, extended Latin and Vietnamese subsets and SIL licenses.
- Broadcast headings and body/UI type throughout the shared shell, readable owned CSS sizes, no legacy mono font token.
- Real POF Flare, Archon Story and Berger sport shooting Flare artwork in an accessible phone carousel. Prev/Next, selector tabs, arrow keys, mouse and native touch swipe. Channel links only; no simulated reactions, commerce actions, or weapon operation functionality.
- Header/channel icon geometry, homepage redundant headings, footer help-link removal without disabling service-worker updates.
- Contact page with Support, Advertise, Pro Squad and Inquiries destinations.

## Current status

The coordinator explicitly lent the five previously blocked files. Contact is now registered in the public server access map and visitor navigation list. Calendar logos are static, centered, borderless, and constrained to 160×44; duplicate calendar and Academy headings are removed. The previous unapplied ownership patch has been applied and removed.

Hosted run [50419585849](https://github.com/TNGO-TV/tngo-tv/actions/runs/50419585849) identified a new phone accessibility regression (`aria-prohibited-attr` on `.homePhoneProgress`). The decorative bars are now hidden from screen readers, while the existing live counter announces selection. Native axe smoke is clear.

The Watch no-JavaScript regression was **not a baseline failure**: base commit `be1b8897` passed hosted run [50400192794](https://github.com/TNGO-TV/tngo-tv/actions/runs/50400192794), and its downloaded build renders Watch visibly in the same local browser. The current bundle puts Watch in React's hidden `S:0` segment. An isolated generated-bundle experiment with `progressiveChunkSize: Number.MAX_SAFE_INTEGER` renders it visibly without changing CSS. React's default 12,800-byte chunk threshold still outlines completed content despite `allReady`.

The coordinator subsequently lent `build/studio-ssr.ts`. The applied fix sets the larger chunk budget **only for `/watch` and its descendants** in the HTML renderer. Every other route keeps its existing budget; Studio preloading, existing `allReady` behavior and RSC streaming are unchanged. The obsolete unapplied patch has been removed. The original Watch first-paint assertion passes, as do homepage hydration and existing Studio overview/tab tests.

Native no-JavaScript proof at 390, 1440 and 1920 pixels confirms HTTP 200, a visible main and zero hidden React segments. Hydrated header navigation from Watch to Brand Channels and back retains the document and has no page errors. See [the report](after/watch-document-report.json) and Watch screenshots: [390](after/watch-first-paint-390.png), [1440](after/watch-first-paint-1440.png), [1920](after/watch-first-paint-1920.png).

Hosted run [50422683024](https://github.com/TNGO-TV/tngo-tv/actions/runs/50422683024) on the preceding head passed every job except the now-fixed Watch assertion. Its two ffmpeg-dependent tests were **skipped**, not passed. Both pass locally with ffmpeg/ffprobe 7.1.5 and zero skips. The existing hosted unit setup does not install ffmpeg or expose a setup input; enabling it there requires a separately coordinated CI bootstrap change. No workflow changes or duplicate job runs were made. The PR body records the final exact-head hosted result.

## Commands

```sh
WRANGLER_REGISTRY_PATH=/workspace/broadcast-wrangler-registry TNGO_CHROMIUM_PATH=/usr/bin/chromium TNGO_TEST_CONCURRENCY=2 TNGO_TEST_TIMEOUT_MS=2400000 node scripts/cloud-verify.mjs
TNGO_CHROMIUM_PATH=/usr/bin/chromium node tests/broadcast-home.browser.mjs
TNGO_CHROMIUM_PATH=/usr/bin/chromium node tests/broadcast-watch-rendering.browser.mjs
TNGO_CHROMIUM_PATH=/usr/bin/chromium node scripts/acceptance/rendered-pages-check.mjs --only=/,/contact,/shooting-sports,/watch,/academy,/news
```

The strict browser test clicks Contact through both the footer and the desktop/mobile header, checks direct HTTP 200, all four contact headings, WCAG violations, local fonts, visible SVG aspect ratios, overflow, artwork loading, selection, keyboard, mouse and native touch swipe. It loads the lazy logo images before checking normalized dimensions, transparent backgrounds, zero tile borders, uniqueness and no animation. System Chromium is required locally because the downloaded Playwright browser lacks H.264/AAC decoding.

## Screenshot index

| View                | Before desktop                   | After desktop                       | Before mobile                  | After mobile                      |
| ------------------- | -------------------------------- | ----------------------------------- | ------------------------------ | --------------------------------- |
| Hero                | [1440](before/hero-1440.png)     | [1440](after/hero-1440.png)         | [390](before/hero-390.png)     | [390](after/hero-390.png)         |
| POF Flare           | [1440](before/phone-1440.png)    | [1440](after/phone-pof-1440.png)    | [390](before/phone-390.png)    | [390](after/phone-pof-390.png)    |
| Archon Story        | [1440](before/phone-1440.png)    | [1440](after/phone-archon-1440.png) | [390](before/phone-390.png)    | [390](after/phone-archon-390.png) |
| Berger sports Flare | [1440](before/phone-1440.png)    | [1440](after/phone-berger-1440.png) | [390](before/phone-390.png)    | [390](after/phone-berger-390.png) |
| League logos        | [1440](before/logos-1440.png)    | [1440](after/logos-1440.png)        | [390](before/logos-390.png)    | [390](after/logos-390.png)        |
| Event Calendar      | [1440](before/calendar-1440.png) | [1440](after/calendar-1440.png)     | [390](before/calendar-390.png) | [390](after/calendar-390.png)     |
| Homepage Academy    | [1440](before/academy-1440.png)  | [1440](after/academy-1440.png)      | [390](before/academy-390.png)  | [390](after/academy-390.png)      |
| Footer              | [1440](before/footer-1440.png)   | [1440](after/footer-1440.png)       | [390](before/footer-390.png)   | [390](after/footer-390.png)       |
| Contact             | [1440](before/contact-1440.png)  | [1440](after/contact-1440.png)      | [390](before/contact-390.png)  | [390](after/contact-390.png)      |
