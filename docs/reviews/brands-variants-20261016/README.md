# Brands — exact responsive variant corrections
Application candidate **bd1afd1ac1d6f4b1ae06924c9a3124fd7536836a**. Independent Home review required. No self-approval or deployment.
Branch review/brands-20261016-rebuild. Parent history preserves review6508590/applicationbe307922 and the separately saved Follow WIP.

## Four actual desktop comparisons
Approved shared Figma6:19 is LEFT; the corresponding rendered brand page is RIGHT. Video differences are the explicitly authorized placeholder substitutions.
| Brand | Comparison |
|---|---|
| POF USA | ![POF USA](pof-usa-comparison.jpg) |
| Hardy Rifles | ![Hardy Rifles](hardy-rifles-comparison.jpg) |
| Archon Firearms | ![Archon Firearms](archon-firearms-comparison.jpg) |
| Grayboe Rifle Stocks | ![Grayboe Rifle Stocks](grayboe-rifle-stocks-comparison.jpg) |

## All four pages, all three variants
| Route | Desktop1440×1000 | Phone390×844 | TV1920×1080, full native content |
|---|---|---|---|
| /brands/pof-usa | [desktop](pof-usa-desktop.jpg) | [phone](pof-usa-phone.jpg) | [TV](pof-usa-tv.jpg) |
| /brands/hardy-rifles | [desktop](hardy-rifles-desktop.jpg) | [phone](hardy-rifles-phone.jpg) | [TV](hardy-rifles-tv.jpg) |
| /brands/archon-firearms | [desktop](archon-firearms-desktop.jpg) | [phone](archon-firearms-phone.jpg) | [TV](archon-firearms-tv.jpg) |
| /brands/grayboe-rifle-stocks | [desktop](grayboe-rifle-stocks-desktop.jpg) | [phone](grayboe-rifle-stocks-phone.jpg) | [TV](grayboe-rifle-stocks-tv.jpg) |
Owner inspected all12 in [phone overview](overview-phone.jpg), [desktop overview](overview-desktop.jpg), [TV overview](overview-tv.jpg). No arbitrary clipping was used to force brand-specific text into Hardy's wording/height.

## Source authority
[Approved Brands file/version2411013607647297212](https://www.figma.com/design/JQDhlv08gq6jJj4YgFAU6Q?version-id=2411013607647297212).
Original TNGO LrmLv0ZJTxj9ILILjCwULx desktop7:2→copy6:19; phone23:2→6:214; TV23:96→6:307. Directory44:471/498/528→2:2/29/59. No Figma modifications.
Current copied-node context/metadata was independently read for these variants and specific All Flares nodes6:134/6:280/11:58. Command's immutable native version remains historical authority; connector reads current copied nodes, not historical snapshots.
Reference captures: [desktop](../brands-20261016/reference-desktop.png), [phone](../brands-20261016/reference-phone.png), [TV](../brands-20261016/reference-tv.png).

## Consolidated findings reconciled
- Flares All restored on desktop/phone/TV, with actual focus navigation to the existing Flares content region. Films/Stories All retained where present in that variant; TV Films has no All action.
- Phone headings24/30 weight800; About20/25 weight800; actions and single Contact14px weight700. Shop label is Shop ↗.
- Exact compact Hardy phone disclosure,350px wide/45px high, ending “This does not control TNGO editorial coverage.” Desktop disclosure remains unchanged.
- Phone footer12px weight500 tagline and dot-separated legal links; native95px footer.
- Desktop text620px, disclosure OUTER530×104px, About section259px; flex stretching removed.
- TV hint398×25 at1426,54,20px weight500. Native Watch films icon exported from6:340 into public/brands/ui/watch-films.png, rendered26×26. Hardy TV uses its approved short sentence; other short TV copy is the first complete sentence of each existing verified brand description.
- TV hero art spans behind136px rail. Content ends after four images; desktop About/Contact/footer are hidden only in TV, with no hidden focus targets exposed.
- All variants retain3uncropped16:9 film slots → Short Stories → Flares →4unlabelled FIT image slots. No real video integration, titles/durations or claims invented.

## Exact rendered geometry assertions
[Native measurement/assertion results](native-geometry.json), [reproducible check](native-geometry-check.mjs). Assertions use0.02px tolerance on requested native dimensions/positions, not a fabricated screenshot similarity score.

| Hardy reference target | Source | Observed |
|---|---|---|
| Phone Stories title y |988.75|988.75|
| Phone Flares title y |1353.75|1353.75|
| Phone gallery container y |1519.75|1519.75|
| Phone first image y (container+20 padding) |1539.75|1539.75|
| Phone footer top/end |2111.25 /2206.25|2111.25 /2206.25|
| Desktop gallery y |2172.625|2172.625|
| Desktop About y/height |3296.625 /259|3296.625 /259|
| Desktop footer top/end |3748.625 /3832.625|3748.625 /3832.625|
| TV Stories title y |1138.25|1138.25|
| TV Flares title y |1834.25|1834.25|
| TV gallery y/end |2090.25 /3317.25|2090.25 /3317.25|
| TV image slots/gap |802×601.5 /24|802×601.5 /24|
| TV hint rect |1426,54,398,25|1426,54,398,25|

[All12 viewport observations](results.json): no page errors or document overflow,3film slots/3portrait story slots/4images, no video elements. Main sequence and all visible All links checked on every route. Single phone Contact opens the existing form.
[Fresh unseeded TV entry](entry.json): four independent contexts, accepted age gate→brandsHome focus→ArrowDown Browse brands; no mouse/Tab focus seeding after the gate.
[TV key checks](tv-keys.json): each brand film1→2→3, Down Stories, Escape hero; desktop About absent on TV. TV Contact is intentionally absent per native variant, so an old Enter-contact-on-TV check is retired.
TypeScript PASS; [build PASS](build.log); [lint](lint.log)0errors/imgwarnings. No unrelated backend test repetition.

## Evidence limits
These are actual Vinext/Miniflare routes with isolated migrated brand identities. Populated visual captures use only existing repository image records at the public image API boundary. This demonstrates actual assets/layout, not production publication or authenticated Clerk state. Empty-state/publication behavior was documented separately.
The approved TV key hint is reproduced as design text; it is not a claim that placeholder video playback works.
Follow remains explicitly unavailable; its unfinished real persistence work remains separate and untouched. No backend/Follow/Odoo expansion or production data/config changes were made.

## Changed application paths since6508590
app/brands/brands-baseline.css
app/brands/brand-page-template.tsx
app/brands/brand-media.tsx
public/brands/ui/watch-films.png

All omitted upstream assets are retained by base-tree overlays. No workflow or main/integration changes, PR creation, merge or deployment. Dedicated review branch matches no inherited deployment push trigger.
Home must record exact candidate SHA, Figma version/nodes, observed desktop/phone/TV behavior and PASS/FAIL. The four signed pages use the same reusable renderer; no new future-brand design added.
