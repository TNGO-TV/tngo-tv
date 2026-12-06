# TNGO decisions log

## 6 December 2026 (owner)

**Figma is retired**
- TNGO no longer uses Figma, in any form. The Figma frames were grey wireframes, and copying them put wireframe text ("Label", "Title", "Price", "DD MON", size notes) on live pages.
- All Figma tooling, checkers, tests, frame exports and "match Figma" rules are removed from the repository. Do not add them back, and do not match, compare against or export from Figma.
- Every earlier entry in this log that mentions Figma frames, Figma checks, zero-pixel comparisons or frame approval is void.
- Pages are being redesigned in code, page by page. Until a page is replaced, it keeps working: wireframe text is replaced by real labels or proper empty states.
- An empty media slot shows a neat neutral placeholder box at the slot's shape, with no size, format or wireframe text.

## 4 November 2026 (owner, build and ship)

Direct owner instruction verified in independent review chat `01a1a2dc-5354-7792-939a-d9334fa10d2f`, turn `01a1a5b1-cd0b-7ac1-b0c4-de46c4d7bef9`. The owner explicitly requested distribution to all threads. This mode supersedes earlier conflicting checker and visual merge gates.

- Builders push each checkpoint to their feature branch whenever `cloud-verify` passes.
- Review merges qualified checkpoints into `claude/integrate-lanes-20261009` within the hour: passing `cloud-verify`, no secrets/live Stripe/workflow changes, additive migrations, and affected pages loading on `tngo.tv` without errors.
- Revert only if `tngo.tv` breaks.
- B priority: H5P authoring and learner completion in a real browser, only gradable question types shown, scores authoritative in D1, signed Mux playback.
- A priority: page improvements; Homepage, Academy, Shop, account pages, then Studio. Coordinate Academy changes with B.
- Review owns the single merge/deploy queue and checks `tngo.tv` after each deployment. Command avoids duplicate integration pushes.
- One short status line per merge; full report at the end of each day. No questions or approval requests.

## 3 November 2026 (owner, reaffirmed in Command)

**Academy acceptance**
- Exact H5P release binding is resolved. The implemented fix is `b08d1713`, with migration journal registration `87c193bd`; the combined source at `87c193bd` passed the complete 1,855-test verification. Evidence: `docs/testing/evidence/HOME-H5P-RELEASE-BINDING-20261103/verification.json`.
- Feature, integration and deployment acceptance requirements remain in force.
- No questions are required for these directions. Command forwarded them to the Academy implementation chat and the independent reviewer.

## 27 October 2026 (owner)

**Brand pages: build-out comes last**
- Brand pages are built out only once the owner's team has walked the ENTIRE site for media planning, and the owner says the walk is finished.
- Until then:
  - no brand media is uploaded or published
  - no brand page is filled or populated
  - no brand is invited or onboarded to Brand Studio
- Brand pages stay as their layout with placeholders.

**Academy**
- Courses, enrolment, payments, progress and certificates run on TNGO's own database. The old ERP is not used.
- H5P (open source) provides the instructor tools: slides (Course Presentation), quizzes (Question Set) and click-in-video (Interactive Video).
- H5P must match TNGO's style exactly:
  - TNGO tokens only: Plus Jakarta Sans, TNGO colours, buttons and icons.
  - No H5P logos, marks or default look.
  - The editor sits inside Course Studio.
- Courses have no Stories and do not use the brand-page layout.

**Platform**
- The old ERP is removed from the entire platform. All the old ERP code is deleted, whatever depended on it.
- There is no beta gate, no test site (the old test domain / test Worker) and no demo, demo copy or demo testing. tngo.tv is the only site.
- A media placeholder is not a demo. Placeholders show to everyone as a neat neutral box (no size text since 6 Dec 2026).
- Nothing is hidden when empty. Empty sections show their placeholders. News is never removed or hidden. This replaces "any empty row is hidden" from 11 Oct.

## 11 October 2026

**Video and hosting**
- Mux plays video on tngo.tv only.
- Each founding brand shows 3 featured films on tngo.tv. The other films stay as private drafts for the team to practise publishing.

**Design**
- Typeface: Plus Jakarta Sans.
- Player controls use icons, not words, so they fit narrow screens.
- Everyday controls use standard icons. TNGO draws its own signature icons only for actions seen all the time: Flare, Hit, Miss, Flip, Bunker, Verified, Films, Stories and Academy.

**Formats (premium standard)**
- Only these shapes are accepted:
  - Stories: 9:16 video, at least 1080 × 1920, up to 3 minutes.
  - Films: 16:9 video, at least 1920 × 1080.
  - Flare photos: 4:5, at least 1080 × 1350.
- Anything else is refused at upload, with a message giving the right export size.
- Nothing is cropped, stretched or shown with bars.

**TNGO lingo**
- Posts are Flares. Share is Flip. Like is Hit, and dislike is Miss. Save is Bunker.

**Brand channel rows, in order** (empty rows show placeholders and are not hidden, per 27 Oct)
1. Films (16:9).
2. Stories (9:16).
3. Flares.

**Publishing**
- Businesses are vetted once, when they join. After that, Flares and videos publish instantly.
- TNGO can take anything down at any time.
- The rights confirmation tick-box at upload stays.
- Paid Academy course videos are reviewed by TNGO before they go live.

## 12 October 2026

**TNGO News**
- tngo.tv/news is TNGO's news section. The Monday MUSE is the Monday headline article.
- Articles come from the TNGO Newsroom in Notion. Only rows set to Approved are published.
- Every article needs one 16:9 headline photo, at least 1600 × 900, with alt text and a credit.
- Only the news pages of tngo.tv are open to search engines.
