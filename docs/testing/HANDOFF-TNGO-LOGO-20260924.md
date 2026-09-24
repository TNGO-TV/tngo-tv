# TNGo logo — new-task handover

## Owner's immediate objective

Focus on developing and approving the TNGo logo with the owner. This is a logo/design task, not another infrastructure or site-completion task. The owner wants to work closely on the logo now; follow their next sketches, references and corrections. Do not start unrelated implementation work.

## Confirmed decisions

- Intended brand name: **TNGo**, with that capitalization. Drop **TV** from the displayed brand once the approved logo is confirmed.
- The owner describes the name as representing **The Tactical Nation**, with **Go** representing the app and site.
- Primary website: **https://tngo.tv**, owned by the user. The .tv domain does not mean TV must appear in the logo.
- Do not reopen the naming debate or the unrelated Vietnamese company discussion.
- No new logo/design direction has been approved in this conversation. Colours, typography, symbol and composition remain for the owner to decide; do not present assumptions as an agreed brief.
- Explicit owner instruction: **“Deploy but branding is only done once approved logo is confirmed.”** Current logo and TNGO TV presentation remain intentionally live. Do not deploy logo concepts or apply the proposed rebrand before explicit logo approval.

## Live and source state

- Public Site: appgprj_6a8c3d1418188191a3467d4d3b44d2b5.
- Live **v89**, published source **4a5babbbc85566288ea6f8167c73473f0353f2e7**.
- Most recent implementation/evidence commit before this handover: **488c4a5**. This handover is saved in the following documentation-only commit; check current HEAD on entry.
- Designated Central checkout: `/srv/ammosync/workspaces/tngo-central-so4`, branch `codex/central-policy-integration-20260921`. The default tngo-tv-current workspace belongs to Accounts; do not edit it for Central work.
- Last verification: **472 tests passed**. Twelve live new-domain URLs returned200 without redirects, including Academy, Account, Sign-in and Sign-up. Old-domain website navigation redirects to the identical path/query on tngo.tv. The origin rejection reported by the owner was fixed in v89.
- Real account/provider acceptance is not implied by those HTTP checks.
- Earlier unapproved TNGo text/wordmark experiment is preserved in **18e7692** and was removed from release in **82b1e5a**. It is NOT the approved design. Do not cherry-pick it wholesale or overwrite later route fixes. Reapply only reviewed changes after logo approval.

## Existing assets and application touchpoints

Inspect actual assets before proposing edits:

- `public/tngo-logo.png` — current supplied mark.
- `public/favicon.svg`.
- `public/icons/install-192.png`, `install-512.png`, `maskable-512.png`, `apple-touch-icon.png`.
- `app/site-header.tsx` — current logo plus separate TV badge.
- `app/homepage-view.tsx` and `lib/domain/homepage.ts` — footer/default homepage content.
- `app/layout.tsx`, `public/manifest.webmanifest`, `public/offline.html`, `public/sw.js` — metadata and installed/offline experience.
- Existing media players and house-message artwork also reference the current logo.

Do not alter third-party brand marks, supplied editorial media or immutable legal-policy revisions as part of a logo replacement. Stored homepage content may need a separate controlled update; changing defaults does not rewrite it.

## Suggested working sequence

1. Read this handover, repository instructions and current Git state. Acknowledge the owner's brand decisions and invite their starting artwork/reference or first instruction.
2. Work on a small number of clearly labelled concepts/iterations. Keep original assets intact. The prior text-only wordmark is merely an abandoned proposal, not a constraint.
3. Assess selected designs at small sizes, in the site header, light/dark backgrounds, app icon and social avatar. Show actual previews for owner review; keep concepts out of production.
4. Get explicit approval of the exact logo/version. Only then prepare the approved master artwork, practical vector/raster exports, transparent/light/dark versions and icon variants as appropriate to the approved design.
5. Separately implement the approved branding across the existing application, verify and publish through the existing Sites workflow under the applicable owner instruction. Do not scaffold a replacement site. Preserve DB/BUCKET, private media and test-only Stripe.

For AI-generated raster concepts or edits, use the imagegen skill/tool. For precise existing SVG/vector changes, work in vector/code rather than rasterizing by default. Do not fabricate a claim that a raster concept is an editable vector master.

## Official profiles (owner supplied; included in v88 and retained in v89)

- X: https://x.com/officialtngo
- Instagram: https://www.instagram.com/tngo.tv
- Facebook: https://www.facebook.com/tngotv
- YouTube: https://www.youtube.com/@tngotv

These are profile links, not authorization to post or change external account avatars.

## Parked work — context only

Zoho setup remains pending for operations, sales, info, support, brands, creators, content, privacy and copyright @tngo.tv. Authentication/provider domain migration, existing Stream origins, connected policy-acceptance adapters and real-account testing remain open. Do not let those distract from the owner's logo task.

References: `docs/transition/MUX-ASSESSMENT-20260924.md`, `docs/transition/TNGO-DOMAIN-AND-MAIL-20260924.md`, `docs/testing/HANDOFF-CP-DIRECT-URLS-20260924.md`. Earlier runbooks that proposed broader redirect/rebrand work are superseded by the owner's later clarification and logo-approval hold.

## Ready-to-paste new-task prompt

Read `/srv/ammosync/workspaces/tngo-central-so4/docs/testing/HANDOFF-TNGO-LOGO-20260924.md` and work with me on the **TNGo logo**. TNGo represents The Tactical Nation, with Go representing the app/site. The primary domain is tngo.tv. We are dropping TV from the displayed brand, but no rebranding may go live until I approve the exact logo. v89 is live with the existing branding. Focus on logo design and my next references/instructions; do not reopen naming or start unrelated site work. Preserve the current assets and show concepts for review before applying anything to the website.
