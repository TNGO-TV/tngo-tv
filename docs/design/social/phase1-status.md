# Social phase 1 — working checkpoint

Status: incomplete. Branch codex/social; base c0b6ec7. Cloud workspace recovered after exec-server transport disconnect.

Part A source is present: schema, session-bound profiles/follows, Flare drafts/images/feed, Hit/Miss/Flip/Bunker, reports, blocks and owner moderation. Six focused data/domain tests passed before disconnect; TypeScript passed after API response typing fixes. Full verify and browser acceptance have not run. A React ref lint failure was corrected after recovery and needs recheck.

Part B (Stories, comments, notifications UI, onboarding, settings) remains to implement. Messages are design only. Two PRs are required. No deployment or live-data changes are authorized.

Known external blockers: CLI GH_TOKEN was rejected by gh auth status; the connected GitHub app remains to check. Figma static SVG asset download returned HTTP 403; temporary asset URLs must not enter source. Existing Unicode navigation symbols are provisional and must not be claimed as matching the approved icon assets.

Earlier design evidence is preserved separately. This checkpoint does not claim feature completion or PR readiness.
