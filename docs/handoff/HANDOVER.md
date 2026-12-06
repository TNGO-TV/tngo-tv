# TNGO handover, 27 Oct 2026, 02:50 PT (CURRENT: replaces every earlier handoff)

Read these in order. Where they disagree with any older doc, prompt or runbook, these win.

> **Figma is retired (owner, 6 Dec 2026).** TNGO no longer uses Figma. Do not match, compare against, export from or check pages with Figma, and do not add Figma tooling. Any older note, prompt, evidence file or runbook that says otherwise is void. Pages are being redesigned in code, page by page.

1. This file.
2. [Owner orders, 27 Oct](owner-orders-2026-10-27.md): every PR and where it went, the News finding, the prompts.
3. [Decisions log](decisions.md): the owner's standing decisions.

## The owner's rules (27 Oct)
- **tngo.tv is the only site.** No test site, no old test domain, no tngo-tv-test, no previews. Never send the owner an old link.
- **No beta gate. No demo**, no demo copy, no demo testing, no sample or fake content, no invented copy, no "test mode" wording.
- **A media placeholder is not a demo.** An empty media slot shows to everyone as a neat neutral box at the slot's shape, with no size or format text (6 Dec 2026).
- **Nothing is hidden when empty.** Empty sections show their placeholders. **News is never hidden or removed.**
- **The old ERP is deleted from the whole platform**, whatever depended on it.
- **No Figma (6 Dec 2026).** Figma and its checker are retired. Pages work at 390 / 1440 / 1920 without overflow, and show real labels or proper empty states.
- **Academy:** data lives on TNGO D1. H5P provides slides, quizzes and click-in-video, styled exactly as TNGO with no H5P marks. No Stories on courses. The old Academy is deleted.
- **Brand pages:** placeholders only. No brand media, no filling, no brand invites until the owner says the team's walk is finished.
- **App:** parked until the website is done. It needs the owner's Expo account first.
- Owner step later: point the SES event destination at https://tngo.tv/api/internal/email/delivery-events.
- Stripe test mode only. Never touch Boston, secrets or production settings outside the release workflow. No questions to the owner. No "done" with an open item.

## Who does what
| Who | Job |
|---|---|
| **Claude session on TNGO-TV/tngo-tv** | Merger and final check (Prompt 1): clean up #94, merge, release to tngo.tv, check the live site, then review and merge every Codex PR. |
| Codex: Academy builder | Builds the Academy with D1 and H5P. Starts from claude/beta-batch. |
| Dot | Approves releases (the production environment). |

## State at 02:50 PT
- **PR #94** (`claude/beta-batch`) holds all the night's work, plus #93 and #95–#97. Not merged yet.
- **#98** (two Studio test files) and **#92** (the reviewer's NO-GO record, docs only) are not in #94.
- **#58–#60** were merged on 25 Oct.
- The reviewer's NO-GO report is in #92 (`docs/releases/beta-2026-10-27.md` on t7/independent-review-20261027). The open items there are the beta gate (now deleted by order), real-service checks, no APK, and Lighthouse mobile under 90 on every page (/ 65, /brands 72, brand page 67, /academy 69, /watch 53, /news 57).
