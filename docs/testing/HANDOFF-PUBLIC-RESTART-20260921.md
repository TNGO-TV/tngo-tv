# Public restart — policy/help/age entry and hosted viewer checkpoint

21 September 2026. Under resumed Central Command task `01a0c3c3-57b3-7850-9d24-7d94507f105b`. One bounded checkpoint; no deployment, renderer duplication, policy assent, account changes, messages or content publication.

## Source and disposition

Read Central's September 21 handover, five-point Public restart, ownership, current release pointer, prior FINISH-PUBLIC handover, candidate code handoff and release gates. Preserved Public `a8797d2` by fast-forwarding its worktree to shipped v86 `85d75253c08ad557d698b3206a480f24098c9e96`, then created `codex/public-policy-review-20260921`. Earlier Public fixes shipped in v82; shared recovery/navigation/enlarged-homepage work shipped in v83. Those historical open items are not reintroduced as current defects by this checkpoint.

Inspected policy candidate `2d1ed1a71446c0cd56a77a2c0498164a5dc69a8f` through read-only Git objects. Candidate remains unmerged here; Central checkout was clean at the same commit after review. No application files changed: findings concern Central's shared age-entry/navigation integration, so this commit contains evidence, reproducible acceptance scripts and handover only. Central need not cherry-pick an application fix from it.

**Verdict:** the exercised anonymous viewer journeys work on the hosted v86 baseline. Public policy-entry accessibility is **not ready for sign-off**: keyboard focus escapes the modal and standards are not reachable before the page asserts agreement. Candidate's shared footer alone does not resolve these. This is not a rejection of Central's guided three-person pilot scope; Central must decide that scope and resolve/record these shared limitations. Signed-in Academy/Studio acceptance remains with its owners.

## Fresh hosted evidence (not fixtures)

`evidence/PUBLIC-RESTART-20260921-hosted.json`: 27 observations, no runner errors, Linux headless Chromium 153.0.8010.12, widths 1280 and 390, real `https://tngotv.com` responses. Saved release pointer identifies v86; the browser itself does not prove the server's Git SHA or constitute a new deployment receipt.

- At both widths: home → Brands (four cards) → Hardy with official-channel disclosure → Watch; Creators film → Watch; Shooting Sports → home; `/install` and named home-return link worked.
- Fresh age entry appears at both widths. First Tab reaches the entry button; next Tab leaves the modal for the obscured logo/header, then other background controls. Dialog contains zero policy links. This is a reproduced shared accessibility defect, not a passing check.
- `/legal` returned 404 and no policy navigation. This is expected for the unpublished candidate, not a newly broken published route. Direct homepage, Watch and install responses retained `noindex, nofollow, noarchive, noimageindex`.
- Actual catalogue GETs returned 35 playable videos: Hardy 21, Archon 10, POF 3, Grayboe 1; none of the five excluded marketing IDs was present. No catalogue record was changed and no excluded playback grant was requested.
- One actual Hardy original, “Hybrid walk through off the shelf”, played via the normal hosted library/provider path: currentTime 1.010421, readyState 4, video dimensions 240×426. Escape removed the video and returned focus to the exact trigger after a 1,500ms wait. No caption tracks were exposed for that sample. This verifies a brief real playback sample, not full-film editorial review, all 35 playback paths, caption accuracy or physical-device compatibility.

Write methods were blocked throughout: 19 POST attempts to the public host were aborted. Their bodies/URLs were not retained or inspected, so this run does not classify them or prove normal telemetry/provider/cookie behavior. Service workers were blocked to isolate current navigation: no offline/install/update or unrestricted network audit is claimed. No simulated API response or fixture was substituted. No signed playback URLs, cookies, credentials or session state were saved.

`evidence/PUBLIC-RESTART-20260921-entry.json`: targeted hosted follow-up at 390px with **computed font and line heights doubled**, not physical browser zoom. Install help kept a 390px document, visible 3px keyboard focus outline and successful home return. Age button remained focusable/clickable, but initially extended to x=397.36 in a 390px viewport despite document width reporting 390. Scrolling moved it to x=390.36. The follow-up `inViewport` boolean tests vertical visibility only; the saved rectangle is authoritative for horizontal fit. This exposes an internal age-card resize issue, not a claim that all enlarged content is inaccessible. Homepage retains the existing `mailto:hello@tngotv.com`; no delivery was tested.

## Read-only candidate review

`evidence/PUBLIC-RESTART-20260921-candidate.json` records reviewed source hashes and all five bundled policy content hashes; each matches its declared SHA-256. Central's earlier 443-test full verifier and 11 built-browser scenarios are credited as **historical local candidate evidence**, not rerun or hosted evidence.

Candidate provides semantic document headings, lists, privacy tables, descriptive links, focus-visible outlines, `/legal` index and five documents; direct legal layout has Home/All policies and no age gate. Root `PolicyFooter` links all five documents after route children. Existing age gate remains byte-for-byte unchanged from v86: no pre-entry policy links or initial focus/containment logic, and still “By entering, you agree to responsible-use and community standards.” A footer behind the modal is not an accessible pre-entry policy-review path. No rendered page view is an authenticated acceptance receipt.

The historical legal harness sets main font size to 200%; explicit rem-sized headings do not necessarily double. It does not establish actual browser 200% zoom, screen-reader output or keyboard access from a fresh gated homepage. Do not replace those gaps with a new generic fixture count. Proposed September 14 effective dates still require Central's actual-publication date/hash handling. No legal wording or date was changed here.

## Exact shared integration requests

1. **Central: age modal focus (`app/age-gate.tsx`, shared layout).** Move initial focus into the modal after hydration, contain Tab/Shift+Tab, make background content inert while active and restore useful visible focus after entry. Preserve existing session-only age choice and storage-failure fallback. Reproduce with a fresh session at 1280/390: Tab from entry must not reach hidden logo/Watch/Sign in; test reverse traversal and screen reader dialog announcement. Escape must not silently confirm age or create assent.
2. **Central + Legal: pre-entry review and truthful wording.** Integrate discoverable named links to the actual policy candidate within the entry surface when those routes are released; legal documents must remain readable without age affirmation. Provide a clear route back to entry. Resolve the generic agreement assertion with approved wording; do not treat sessionStorage `tngo-age-confirmed=yes` as account/entity assent, tracking consent or acceptance of five hashes. No early link to still-404 production documents should be published independently.
3. **Central: enlarged age-card fit (`app/globals.css` age styles).** Reproduce the 397px button edge at 390px with doubled text; permit content to shrink/wrap without horizontal modal scrolling, retain vertical scroll and visible focus. Test actual 200% browser text/zoom as well as computed scaling. Do not conceal clipped labels with overflow hidden. No shared stylesheet was edited by Public.
4. **Central/App + Legal: help and policy integration.** `/install` already works; retain its home return and standalone readability. Add approved general playback/reporting/help destinations only when supplied. Candidate copyright/community role links are presentation, not proof of a reporting service or mail handling. No employee names requested. Policy footer from Studio/account still requires their owners' real signed-in accessibility/assent review.

## Remaining gates and reproducibility

Central owns policy release date/hashes, mailbox/privacy/reporting operational disposition, shared integration and publication. Academy owns verified account/version assent; Studios owns creator/entity assent and separate asset permissions. No retrospective acceptance, rights changes, reimports or new policy claims.

Physical remainder: Safari/macOS and iOS actual fullscreen/rotation/captions, Android physical playback/install, TV directional/select/back controls, OS text size and screen-reader announcement/focus. Record browser/device, live version, approved film ID and actual results. Hosted headless Chromium sampling does not close those gates; absence of sample captions does not authorize fabricated tracks. Real signed-in viewer return/logout and Academy/Studio role/private-media cases remain outside this anonymous checkpoint.

Reproduce sequentially from this repository with an installed Playwright module:

```
TNGO_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/acceptance/public-restart-hosted.mjs
TNGO_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/acceptance/public-restart-entry.mjs
```

These run against the live site, use bounded navigation/one short playback sample, block write methods and save sanitized reports. They record observations including defects; completion counts are not all-pass accessibility assertions. Review `errors` and individual observations. Both scripts passed syntax checks and scoped ESLint; `git diff --check` passed. Application/lockfile are unchanged, so the full cloud verifier was not rerun: v86's 443 tests and candidate's 443 tests remain separately attributed historical validation.

Changed routes: none. Changed files: this handover, three evidence JSON reports and two acceptance scripts. No Central checkout mutation, deployment or outbound human message. End this bounded checkpoint; next work is Central's shared entry integration and owner-led real-device/signed-in acceptance, not another replay of shipped fixture checkpoints.
