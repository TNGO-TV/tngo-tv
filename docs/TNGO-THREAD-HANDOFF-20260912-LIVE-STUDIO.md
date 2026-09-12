# Start here — TNGO TV live homepage and Operations Studio

Continue the existing application in `/srv/ammosync/workspaces/tngo-tv-current`. Read repository `AGENTS.md`. Do not scaffold a replacement Site or use AmmoSync/LOKD resources.

## Current state

Version **72 is published successfully**. The former publication approval block is resolved for this release. The user reviewed the changes and said “Lets proceed”; native Sites deployment returned `succeeded` on 12 September 2026 at 21:39:08 UTC.

- Public website: https://tngotv.com
- Operations Studio: https://tngotv.com/studio
- Native production URL: https://tngo-tv.zenas-capetown.chatgpt.site
- Site ID: `appgprj_6a8c3d1418188191a3467d4d3b44d2b5`
- Workspace implementation checkpoint: `9e80e4b`
- Release record checkpoint: `ee7c9ae`
- Native pushed release commit: `a997e853a4f8d9a95f2c0e0efd54f73ff2221a34`
- Deployment ID: `appgdep_6aa5c664f4308191bb0a2618238fd59d`
- Saved version ID: `appgprj_6a8c3d1418188191a3467d4d3b44d2b5~appgver_3939c34aa9688191a02509f9aed99afa`
- Environment revision: 14; public audience, D1 `DB`, R2 `BUCKET`, domain and hosted secrets preserved.

## Delivered and accepted direction

The user wants a visually compelling media platform, using BKFC as a quality reference. Keep the accepted people-led opening, real photography, strong editorial hierarchy and concise copy. Brands is one gateway into its channel homepage, not a gun-product catalogue. User prefers action and minimal discussion.

Homepage includes featured film, sourced news cards, live/upcoming event listings, Shooting Sports, Academy, upcoming programming, Creators, one Brands gateway and editorial commitments. Photos have real provenance and attribution; event listings do not imply a TNGO broadcast.

`/studio/homepage` edits section copy, story cards, photos/credits, links, events, visibility and ordering. D1 private drafts, unsaved preview, explicit saved-edition publication, version conflict protection and atomic audit are implemented. Private R2 uploads are exposed publicly only when referenced by a published visible section. Migration `0032_homepage_content.sql` was included in the deployed archive.

Shared owner-only Operations Studio tabs: Overview, Homepage, Brands, Academy, Live events, Media, Partners, Access. Related tools sit beneath the active area. Brands and Academy hubs link to existing channel/course workspaces; existing access rules remain intact.

**Scope clarification already given to the user:** Homepage news headline, summary, photo and source link can be edited. Full TNGO-hosted articles and an article-body editor are not implemented. Existing news cards link to external ISSF reporting. Do not claim a complete hosted article CMS or start building one without a new instruction.

## Validation and limits

`node scripts/cloud-verify.mjs` passed Site identity, typecheck, lint, production build and all 42 test files. Full local public browser checks passed at desktop/mobile widths, including age gate, images, no overflow, 200% text, film playback, Brands gateway and Academy journeys.

Real editor and navigation components also passed isolated browser workflow tests with mocked owner API/pathname/header fixtures. This is not an authenticated production-owner editing session. Native provider status confirms publication; no production draft or content was modified as an acceptance test.

Evidence:
- `docs/evidence/20260912/homepage-news-events/`
- `docs/evidence/20260912/studio-tabs/`
- `scripts/acceptance/media-home.mjs`
- `scripts/acceptance/homepage-editor.mjs`

## Resume safely

There is no unfinished deployment or currently assigned implementation task. The user requested a checkpoint and new task. Read this handoff, inspect current Git status, and continue with their next instruction.

For future releases, use the supported Sites workflow and current validated source. The native checkout `/tmp/tngo-native-release` has a separate preserved history; compare exact source trees before publishing. Never use old media-home archives or assume temporary credentials remain valid. Preserve the lockfile, bindings, site identity, private-media publication boundaries and existing authentication.

Details: `TNGO-RELEASE-20260912-HOMEPAGE-STUDIO.md`, `TNGO-THREAD-HANDOFF-20260912-HOMEPAGE-STUDIO.md`, and `TNGO-THREAD-HANDOFF-20260912-STUDIO-TABS.md`. Their older “not deployed” text is superseded by the successful release record above.
