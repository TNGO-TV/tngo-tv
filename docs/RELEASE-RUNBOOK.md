# TNGO release runbook: Dot (final checks and deploy)

The owner (23 Oct 2026) has made Dot responsible for the final checks and for releasing to **tngo.tv**.
Work through this runbook in order. Don't skip a step. If a step fails, stop and fix it; don't release.

- **Test site:** https://tngo-tv-test.zenas-capetown.workers.dev. Every push to the integration branch deploys here. Never use tngotv.com.
- **Live site:** https://tngo.tv. Only the release workflow below ever changes it.
- **Repo:** `TNGO-TV/tngo-tv`. Integration branch: `claude/integrate-lanes-20261009`.
- **Beta gate:** on. Only the owner, staff (added at /studio/team) and accepted invitees get in.
- **Figma (the source of truth for every screen):**
  - TNGO TV: https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC
  - TNGO SOCIAL: https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT
- **Rules:** docs/BUILD-PLAN.md, docs/OWNER-DEFAULTS.md and docs/specs/*.md.

---

## 0. One-time setup (owner does this once)
1. GitHub → repo → Settings → Collaborators: give Dot **Write** access.
2. GitHub → Settings → Environments → **production** → Required reviewers: add **Dot** (and the owner).
   Without this, a release goes live without anyone approving it.
3. Give Dot view access to both Figma files.
4. Dot uses Node 22.23.4 (`node -v`) if he runs anything locally.

---

## 1. Is the build ready?
1. All feature pull requests are merged into the integration branch, and none are left open with "Blocked" items that matter for this release.
2. Actions → **verify** on the latest commit of the integration branch is **green**.
3. The test site shows that latest commit. Check the latest "Deploy … test" run in Actions; it is green.

---

## 2. Final checks on the test site
Check each page at three widths: **phone 390**, **desktop 1440** and **TV 1920**. In Chrome, use DevTools → device toolbar. Hold each page next to its Figma frame.

**For every page:**
- [ ] It matches the Figma frame: same sections, same order, same shapes.
- [ ] Every media slot without content shows its placeholder box at the Figma shape with its Figma label (e.g. "Film 16:9 · 1920×1080", "Banner 2560×1440", "Story 9:16", "Flare 4:5", "Logo 1800×600", "Mark 1200×1200"), and every empty text block shows its Figma placeholder. A placeholder is not a demo (owner, 27 Oct).
- [ ] No /demo pages, no fake or sample content, no invented copy, no "test mode" wording.
- [ ] Films are 16:9, Stories 9:16 and Flares 4:5. Pictures fill their boxes: no black bars, no cropped heads.
- [ ] Titles wrap to 2 lines and are never cut off.
- [ ] Phone: no half tiles; rows swipe sideways; nothing touches the screen edge.
- [ ] The header menu is the same everywhere: Home · Watch · Brands · Academy · News. The phone bottom bar has icons.
- [ ] TV: you can move around with the arrow keys, and the focus ring is clearly visible.

**Pages and journeys to test:**
| Area | What to do | Pass when |
|---|---|---|
| Homepage | Scroll top to bottom | All sections in order: Hero, Who TNGO is, Channels, How it works, Flares + app, News, Sporting calendar, Opportunities, Academy, Join, Footer |
| News | Open /news, a Feature, Sport (ShotBonus), Brand Spotlight, Industry Watch | Each opens; the latest Monday MUSE is there |
| Calendar | Open /calendar and one event | List and detail load |
| Brands | /brands carousel → each brand (POF USA, Hardy, Archon, Grayboe) | Carousel turns; brand pages load; a film plays; a Story opens full screen |
| Watch | /watch → play a film | Plays within 1 s; captions and full screen work |
| Academy | /academy → a channel → a course → Watch intro (free) → lesson 1 free → Buy course | Intro plays; free lesson opens; checkout opens |
| Checkout | Pay with Stripe **test** card 4242 4242 4242 4242, any future date, any CVC | Confirmation shows; the course appears in My learning (TNGO D1, not Odoo) |
| Lesson player | Play, note at timestamp, mark complete, quiz, certificate | Each works; progress bar moves |
| Social | Sign in → create a Flare → Hit, Flip, Bunker → comment → report | Each works; the report appears in the moderation queue |
| Sign in / Account | Sign up, verify email, sign out, sign in | Works on phone and desktop |

**Speed:** run Chrome DevTools → Lighthouse → **Mobile** on the Homepage, a Brand page, a Course page and /watch.
- [ ] Performance is **90 or higher** on each.

**Safety:**
- [ ] Stripe uses **test** keys (check the Stripe dashboard; the site itself shows no "test mode" wording). Live payments only when the owner says so in writing.
- [ ] The 18+ age gate appears for new visitors.
- [ ] No keys, passwords or tokens are visible in the page source or in the browser console.

If anything fails, write it down (page, width, what is wrong, screenshot), send it to the owner or the thread that owns it, and **stop**.

---

## 3. Soak test (1000 runs, test site only)
1. Make an empty commit on the integration branch with `[soak-test]` in the message:
   ```
   git checkout claude/integrate-lanes-20261009 && git pull
   git commit --allow-empty -m "Soak test before release [soak-test]"
   git push
   ```
2. Actions → **Soak customer journeys**: wait for it to finish (about 30–60 min). It must be **green**.
3. Actions → **app-journeys** → Run workflow (Maestro app checks). It must be **green**.
4. Don't push anything else while these run.

---

## 4. Release to tngo.tv
1. Make sure nothing else is running in Actions on the integration branch. **Pushing during a release cancels its verify, and the release refuses.**
2. Make an empty commit with `[release-tngo]` in the message:
   ```
   git pull
   git commit --allow-empty -m "Release: <one line on what is in it> [release-tngo]"
   git push
   ```
3. Actions → **Release TNGO to tngo.tv**: it waits for approval. Click **Review deployments → production → Approve**.
4. The workflow does the rest by itself:
   1. It refuses unless verify passed for this exact commit.
   2. It checks tngo.tv as it is now, to use as a comparison.
   3. It backs up the production database to the Boston server and proves the backup restores.
   4. It applies the database changes (additive only).
   5. It switches tngo.tv to the new version.
   6. It checks tngo.tv in a real browser, and **switches back automatically** if anything that worked before now fails.
5. Wait until it is **green** (up to 75 min). Don't push anything until it has finished.

---

## Known issue: the release workflow can't see tngo.tv (owner confirmed 26 Oct)
tngo.tv loads normally for people, but Cloudflare answers **403** to GitHub's servers, so the workflow's
"before" and "after" browser checks see only 403. Its automatic switch-back cannot detect a broken release.
Until the owner adds a Cloudflare rule letting the checker through, **section 5 below is the real
check. Do all of it, on a phone and a laptop, straight after every release.**

## 5. After release
1. Open https://tngo.tv on a phone and on a laptop: Homepage, a Brand page, play a film, an Academy course, News.
2. Watch PostHog for the next hour for page errors and speed.
3. Tell the owner: the release commit, what went live, and the check results.

**If something is wrong after release:**
- The workflow already switches back on its own if its browser checks fail.
- To switch back by hand: Cloudflare dashboard → Workers & Pages → **tngo-tv** → Deployments → choose the previous version → **Rollback**. Then tell the owner.

---

## Never
- Never deploy any other way: no `wrangler deploy`, no other workflow, no manual uploads.
- Never delete Worker versions or deployments, never delete database backups, never change secrets.
- Never switch Stripe to live mode without the owner's written OK.
- Never touch the Boston server (2.25.250.28) without asking the owner first; other things run there.
- Never release with a red check, an open blocker, or a page that fails section 2.
