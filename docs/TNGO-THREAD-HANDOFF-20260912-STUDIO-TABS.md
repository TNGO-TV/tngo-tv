# Operations Studio navigation

Continues the unshipped homepage release recorded in `TNGO-THREAD-HANDOFF-20260912-HOMEPAGE-STUDIO.md`.

- Shared owner-layout navigation: Overview, Homepage, Brands, Academy, Live events, Media, Partners, Access.
- Route-aware active area and secondary tool links. All eight destinations remain visible on mobile. Full-document navigation respects the Homepage editor's existing unsaved-change unload protection.
- Brands and Academy have owner-only landing pages with clear links to the existing channel/course workspaces and related tools. Those separate workspaces retain their existing authorization; this navigation does not grant new access.
- Replaced the overview side rail; suppressed duplicated legacy side rails inside the shared Operations Studio. Overview anchors retain access to pipeline, channels, distribution and audit.
- No database, publication, authentication or infrastructure changes in this checkpoint.

Editable-content scope: the Homepage tab edits homepage headings, copy, story cards, photos/credits, destinations, event listings and section order/visibility, using the existing private draft/preview/publish workflow. Selected external news remains linked reporting; this release does not add hosted full-article pages or an article-body editor. Brand and course editing remains in the respective existing workspaces.

Validation: `node scripts/cloud-verify.mjs` passed identity, typecheck, lint, production build and all 42 test files. Log: `/tmp/tngo-studio-tabs-verify.log`. Isolated browser checks exercised the real navigation and hub components at 1440px and 390px, all eight area links and active subroutes. Protected-page/pathname fixtures were used; no production owner data or writes. Evidence: `docs/evidence/20260912/studio-tabs/`.

Not deployed. The earlier automatic publication-review block remains: the prior “publish” was treated as specific to Version 71, and a newer release requires explicit authorization. No push or deployment attempted. Use this latest source together with the homepage content migration when the exact release is approved, never the stale archives described in the preceding handoff.
