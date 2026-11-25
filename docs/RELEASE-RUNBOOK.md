# TNGO release runbook: Dot (approval and live check)

> **27 Oct 2026: tngo.tv now deploys from Cloudflare Workers Builds on every push to the integration branch. See docs/handoff/CLOUDFLARE-DEPLOY.md. The GitHub release workflow below is disabled; the live check still applies after every deploy.**

Owner orders, 27 Oct 2026. These replace every earlier release instruction. Where an older doc disagrees, this one and docs/handoff/ win.

- **The only site:** https://tngo.tv. There is no test site and no preview site.
- **Repo:** `TNGO-TV/tngo-tv`. Integration branch: `claude/integrate-lanes-20261009`.
- **Figma (the source of truth for every screen):**
  - TNGO TV: https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC
  - TNGO SOCIAL: https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT
- **Rules:** docs/handoff/HANDOVER.md, docs/handoff/owner-orders-2026-10-27.md and docs/handoff/decisions.md.

---

## How a release happens

Every push to the integration branch is a release candidate. The **Release TNGO to tngo.tv** workflow runs by itself:

1. **Verify** must pass for that exact commit (type-check, lint, build, every test). If it fails, nothing is released.
2. **Dot approves.** The workflow waits on the `production` environment. Open Actions → **Release TNGO to tngo.tv** → **Review deployments → production → Approve**.
3. It checks tngo.tv as it is now.
4. It backs up the production database and proves the backup restores.
5. It applies the database changes.
6. It switches tngo.tv to the new version.
7. It checks tngo.tv in a real browser and **switches back automatically** if anything that worked before now fails.

Wait until it is **green** (up to 75 minutes). Don't approve a second release while one is running.

### One-time setup (owner)
1. GitHub → repo → Settings → Collaborators: give Dot **Write** access.
2. GitHub → Settings → Environments → **production** → Required reviewers: add **Dot** and the owner.
3. Give Dot view access to both Figma files.

---

## Known issue: the workflow's browser check can't see tngo.tv
Cloudflare answers **403** to GitHub's servers, so the workflow's "before" and "after" browser checks see only 403 and its automatic switch-back cannot detect a broken release. **The live check below is the real check. Do all of it after every release.**

## Live check after every release (Dot)
Check each page on https://tngo.tv at **phone 390**, **desktop 1440** and **TV 1920**, beside its Figma frame.

**Every page:**
- [ ] It matches the Figma frame: same sections, same order, same shapes. Nothing renders as plain, unstyled text.
- [ ] Every empty media slot shows its placeholder at the Figma shape with its label ("Film 16:9 · 1920×1080", "Story 9:16 · 1080×1920", "Flare 4:5 · 1080×1350", "Banner 2560×1440", "Logo 1800×600", "Mark 1200×1200"). Every empty text block shows its Figma placeholder. **Placeholders are part of the design.**
- [ ] Nothing is hidden when empty. News is never hidden.
- [ ] No made-up pages, records or copy, and no wording that says payments are not real.
- [ ] Films are 16:9, Stories 9:16, Flares 4:5. No black bars, no cropped heads.
- [ ] Titles wrap to 2 lines and are never cut off. Phone: no half tiles, nothing touches the screen edge.
- [ ] The header is the same everywhere: Home · Watch · Brands · Academy · News. The phone bottom bar has icons.
- [ ] TV: arrow keys move around and the focus ring is clearly visible.

**Pages and journeys:**
| Area | What to do | Pass when |
|---|---|---|
| Homepage | Scroll top to bottom | All sections in order: Hero, Who TNGO is, Channels, How it works, Flares + app, News, Sporting calendar, Opportunities, Academy, Join, Footer |
| News | Open /news and each category | The Homepage News block and /news both show; empty slots show placeholders |
| Calendar | Open /calendar | List loads; empty slots show placeholders |
| Brands | /brands → each brand page | Figma layout with placeholders only (no brand media until the owner says the team's walk is finished) |
| Watch | /watch | Rows show films or labeled placeholders |
| Academy | /academy and every Academy link | Every link reaches the new Academy (frames 132:3930, 134:4179, 134:4337, 136:4451). No old Academy anywhere |
| Sign in | Sign in as the owner | Works on phone and desktop |
| Age gate | Open tngo.tv in a fresh browser | The 18+ gate shows once |

**Safety:**
- [ ] Stripe uses **test** keys (check the Stripe dashboard). Live payments only when the owner says so in writing.
- [ ] No keys, passwords or tokens are visible in the page source or the browser console.

Then tell the owner: the release commit, what went live, and the check results.

**If something is wrong after release:** Cloudflare dashboard → Workers & Pages → **tngo-tv** → Deployments → choose the previous version → **Rollback**. Then tell the owner.

---

## Never
- Never deploy any other way: no `wrangler deploy`, no other workflow, no manual uploads.
- Never delete Worker versions or deployments, never delete database backups, never change secrets.
- Never switch Stripe to live mode without the owner's written OK.
- Never touch the Boston server; other things run there.
- Never approve a release with a red Verify.
