# TNGO TV — paused task handoff, 12 September 2026

> Historical checkpoint. Owner resumed and Version 70 delivered the corrections. Current state: [destination milestone handoff](TNGO-THREAD-HANDOFF-20260912-DESTINATIONS.md).

## Start here

The owner is moving to a new task at this checkpoint. Read this file first, then the repository AGENTS.md and the latest sections of docs/TNGO-NEXT-STEP-20260909.md. Continue the existing application at /srv/ammosync/workspaces/tngo-tv-current; do not scaffold a replacement, repeat completed milestones, or create another implementation task.

**Status: PAUSED.** The owner explicitly said “Please do a pause here”, then authorized only this checkpoint. Saving this handoff is not authorization to resume implementation, research, testing, provider calls or deployments. Existing hosting continues normally. Resume only when the owner instructs the new task to proceed.

Owner working preference: save a concise, durable handoff at every checkpoint; the owner intends to start a new task from each checkpoint. Include actual release state, unfinished work, latest corrections, evidence and exact remaining inputs.

## Latest owner correction — outstanding, takes precedence

The owner said:

> This is still a catalogue, Sport Shooting is non-existence, creator is non-existence, these need to go to their own "Homepage" enticing viewers and brands, Creator studio is ridiculous as a 6 line explainer, where is the other information on the home page? It has all disappeared?

This is a correction to the last design milestones, not approval that the product is finished. TNGO must be a premium, immersive media business people want to watch and pay for. The selected visual reference is https://www.bkfc.com/: simple, premium, strong media/typography/navigation. Apply that quality across homepage, each channel, brands and components. The earlier Udemy reference concerned Academy course discovery; it does not override the later broadcast direction or justify turning the whole site into a catalogue.

The assistant acknowledged it had cut the homepage back too far. The announced next work, **not yet implemented**, is:

1. Dedicated public Shooting Sports homepage, enticing viewers, brands, competitors and event/content contributors. Main navigation must go to a real destination, not /#shooting-sports.
2. Dedicated public Creators homepage, with a substantive offering and clear routes into the existing working Studio tools. Main navigation must go there, not /#creators. A six-line marketing block is not Creator Studio.
3. Restore useful homepage information and clear gateway sections that were removed or reduced. Reorganize substantial information instead of deleting it. Recover prior source from Git history as needed. Retain current real playback and visual improvements.
4. Keep upcoming content honest and clearly labelled. Do not invent released programmes, athlete profiles, match schedules, sponsor affiliations, testimonials or pricing promises. Use the already-authorized labelled video/banner placeholders where actual content is missing.

Do not quietly reinstate fictional scorecards or programme concepts as real content. Do not treat old speculative percentage economics as binding commercial terms; distinguish restored explanations from final terms. The owner wants meaningful information restored, not reduced to a few links.

Only read-only inspection occurred after this correction. **No source edits, new pages, deployments, tests or provider mutations were performed for it before pause.** Repository was clean at checkpoint start. No new preview server was started.

## Existing source and hosting

- Development branch: codex/backend-recovery-homepage.
- Last source/checkpoint commit before this documentation-only handoff: 3854d1f (Record live channel viewing and next-film acceptance).
- Existing Site: appgprj_6a8c3d1418188191a3467d4d3b44d2b5.
- Public domain: https://tngotv.com.
- Native live site: https://tngo-tv.zenas-capetown.chatgpt.site.
- Last confirmed live release: Version 69, environment revision 14.
- Saved version: appgprj_6a8c3d1418188191a3467d4d3b44d2b5~appgver_b703662999088191b845c53fbf20fc32.
- Deployment: appgdep_6aa5a36294f88191a8d5e785a925606e, succeeded 2026-09-12T19:09:45.622967Z.
- Native release source: ef5c6d8b8cd274fdd55a6bf483bc21ccdb7463f1.
- Version 69/public audience reconfirmed by read-only Sites get_site before the pause. No deployment was made after that release.
- Existing source release checkout: /tmp/tngo-native-release. Reconcile its status before use. Do not assume temporary credentials are reusable. Obtain a fresh short-lived credential through native Sites if needed, without printing/persisting it.
- Main repository has documentation commits after the deployed source; do not conflate those with production changes.

Preserve .openai/hosting.json, D1 DB, R2 BUCKET, current application identity, live audience and production authentication. Independent of AmmoSync and LOKD; do not touch their files, services, credentials or storage. Do not reset history or force-push. Follow existing Sites release authorization after owner resumes; do not request prior setup/publication approval again.

## Where the next task should look

- app/page.tsx: homepage. Creators and Shooting Sports are still short inline sections with IDs creators and shooting-sports. This is the defect the owner is identifying.
- app/site-header.tsx: Creators/Shooting Sports currently use homepage anchors; Academy and Watch have real routes.
- app/broadcast.css: shared broadcast typography and latest layout styles. Font is self-hosted Bebas Neue with SIL OFL under public/fonts; body is Arial/Helvetica.
- app/course-studio/page.tsx and app/course-studio/course-studio.tsx: real course workspace with course creation, curriculum, uploads, pricing and review. Do not replace it with a marketing explainer or rebuild its completed backend.
- app/channel-studio/page.tsx: re-exports app/brand-studio/page.tsx, the working channel workspace.
- app/channel-access/page.tsx: re-exports the invitation acceptance page app/brand-access/page.tsx. It requires an invitation; do not use it as a generic public creator application form without changing the actual flow.
- app/manufacturers/: public brand directory/pages, shared official-media library, social/contact components.
- app/watch/page.tsx: channel-aware viewing directory with published channel cards.
- No /creators or /shooting-sports public homepage had been built when paused.

Relevant historical commit fa882ba introduced the simplified homepage and removed the prior long sections. Inspect its parent/diff to recover earlier independence/editorial charter, creator explanation, brand benefits and embedding information. Latest code retained Origin, hunting, upcoming sports/events, partner placements, Academy and real brand films but reduced the commercial/creator explanation too aggressively. Preserve the owner's Second Amendment/USA-facing and global lawful-ownership direction.

## Completed capabilities — do not rebuild

- Clerk production application/instance exist; production owner binding already authorized and completed in prior work. Owner account: zenas.capetown@gmail.com. Do not recreate Clerk or repeat signup walkthrough as a prerequisite.
- Creator pricing, private course-media upload, exact-version moderation/review, upload-abuse limits and publication controls were completed previously.
- Version 67: connected standard Academy video/course-cover/banner placeholders and owner banner management at /studio/academy-layout; real private banner upload/draft acceptance. Announced courses remain upcoming until approved/published.
- Owner-announced courses: Reloading – Beginner; Get PRS Ready; Be Prepared: Protecting Your Castle; Firearms 101 with Safe Storage, Responsible Ownership and Critical Gun Care.
- Firearms 101 is a course. Menu opens /academy/upcoming/firearms-101, and a published course with matching slug supersedes the announcement. Library belongs in account navigation, not among course categories.
- Academy categories/menu currently include Firearms 101, Range Days, Precision Rifle, Reloading, Tactical Training. Do not fabricate additional named courses.
- Version 68: media-led Carbon Hunter homepage, simpler main menu, shared typography, stronger Academy presentation. Owner now says substantive information must return and real destination pages must be built.
- Version 69: compact brand heroes, consistent film cards/filtering, Watch channel directory, explicit Watch next and final Back to films. Next uses the visible filtered collection order and skips unavailable videos. It never automatically advances on ended. Original opening-card focus is preserved on close.
- Fixed a next-film bug: old stream teardown cleared new play intent. Attachment now restores the intent after cleanup for explicit Play/Watch next/Retry gestures.

## Verification already completed

See docs/broadcast-design-20260912.md, docs/channel-viewing-20260912.md and docs/evidence/20260912/.

- Final Version 69 code passed node scripts/cloud-verify.mjs: identity, typecheck, lint, production build and complete test suite (41 test files). No need repeat until resumed changes justify it.
- Local fixture browser tests cover next film, pending skip, final return, keyboard focus, search/reset, simulated503 recovery through Retry, Escape and390px viewport controls. Fixtures use an existing local Hardy clip; they are not live-provider proof. Reproducible script: scripts/acceptance/channel-player.mjs with caller-provided Playwright module.
- Real public provider acceptance: Watch exposed4published brand cards; POF Renegade → Revolution Di → Revolution all played with video time advancing through Watch next. Final return restored focus. Phone-width next-film also played, without document overflow. All3POF card artworks loaded successfully.
- Earlier live homepage Watch button successfully played Carbon Hunter. Hardy21, POF3, Archon10 and Grayboe6 public films were already verified; do not repeat the full40-film audit.
- Browser viewport checks are **not physical-device acceptance**, which remains outstanding.

## Media / commercial / legal boundaries still in force

Videos remain in Cloudflare; no new original-video transfer to VPS was done. A small pre-existing local Hardy acceptance clip exists in public/hardy; do not confuse this with migrating the cloud catalogue. Do not repeat private upload reservations or provider imports without reconciling saved state.

Human approval controls remain mandatory. Private technical playback was proven earlier, but that does not authorize publication of technical fixtures or constitute approved Academy trailers. Automated content classification remains unconnected; technical processing tests are not content classification. Stripe stays test-only until an explicit launch instruction. Google/public signup and any remaining provider dependencies must be reported from evidence, not assumed complete because the website renders.

Legal/operator incorporation, geographic coverage and final commercial terms remain explicit unknowns. Preserve draft/private defaults and existing content rights/provenance exclusions.

## New task resume instruction

When the owner explicitly says proceed, implement the outstanding dedicated Shooting Sports and Creators homepages and restore the missing homepage substance. Reconcile existing APIs, invitation/account roles and Studio capabilities before connecting calls to action. Keep development and review concrete; do not stop at a plan or another login-only milestone. Validate changed code once, use the existing authorized Sites release workflow, verify the actual visitor journeys, then save the next checkpoint for the next task.
