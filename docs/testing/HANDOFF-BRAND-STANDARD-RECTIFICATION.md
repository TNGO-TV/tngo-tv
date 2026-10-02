# Corrective handover: one standard brand page

Date: 2 October 2026. Owner requested a saved report of the failures, the assistant's statements, and actionable repair instructions. This is the authoritative continuation for brand-template correction; it supersedes conflicting presentation advice in earlier handovers. No logo development.

## Owner's requirement

One standardised customer-facing page for ALL brands, including the four originals: Grayboe, Hardy, POF USA and Archon. Same banner proportions, identity structure, typography, spacing, navigation, buttons and tile dimensions. Brand assets, factual information, links and content vary; layout does not. Empty optional sections disappear. No per-brand custom theme or layout. The owner must not have to inspect unfinished work repeatedly to discover basic defects.

Required identity: logo, name, small gold bullet verification mark; website link beneath; social icons underneath. Buttons: Watch Videos, About, Contact, Shop Now. Shop Now opens the brand website for now. Feature Videos and Instructional Videos allow up to three each; unused instructional section is absent. Older public videos remain in the library. User Experiences and up to three news/launch/special tiles are optional; do not invent content.

## Assistant statements preserved from this conversation

These quotations are included so the owner does not need to copy them. They acknowledge defects; they are NOT evidence that repairs have occurred.

> Yes—this is the current shared template, and it does **not meet the standard you requested**. I was wrong to present it as finished.
>
> The screenshots show the problems clearly:
>
> - An oversized banner with black side gutters pushes the brand identity and controls below the screen.
> - Uneven photo columns dominate the page.
> - The same photograph appears in the banner and gallery.
> - The page prioritises photographs over the brand information and videos.
>
> The shared template needs a compact, consistently proportioned banner; brand identity and buttons immediately beneath it; then Feature Videos, optional Instructional Videos and User Experiences. Photography should be a secondary, consistently sized gallery.
>
> That correction belongs in the **single shared template across all four brands**. Passing code tests did not establish that the design was acceptable.

> **The template and instructions exist, but they do not agree with each other or fully reflect your requirements.** The implementation became the standard without a properly resolved visual specification. That is the failure.

> **The system can therefore accept artwork prepared to its own instructions and still display it badly. That is a template problem, not a brand submission problem.**

> **Brands are being given asset instructions without a faithful preview of the page those assets will produce.**

> You said **one standardised page for every brand**. I failed to enforce that.
>
> Every brand gets the same banner dimensions, layout, typography, spacing, buttons and tile sizes. Only their logo, information, links and content change. Unused optional sections disappear.
>
> The four original brands must follow that exact template too. The setup guide must describe that same template precisely. **No bespoke layouts or exceptions.**

> The Hardy screenshots show the same failure: portrait artwork squeezed into landscape video cards, awkward titles such as “Class Hardy Why Hardy Reel,” and oversized photographs dominating the page.
>
> I called this finished when it wasn’t. **One shared template is not enough unless the artwork, titles and sizing consistently meet that template.** That responsibility was mine, and you should not have had to catch it.

## Evidence and source locations

Owner screenshots in this conversation:

- `Screenshot 2026-10-02 135148.png` and `Screenshot 2026-10-02 135138.png`: POF banner with broad dark side areas and oversized masonry photography; banner photograph repeats in the gallery.
- `Screenshot 2026-10-02 135434.png` and `Screenshot 2026-10-02 135424.png`: Hardy feature cards with portrait artwork in landscape frames, awkward titles, and tall uneven photography.

These images are conversation attachments, not copied repository assets. Their Windows paths are not portable. The textual findings here remain usable without the owner's laptop. Existing repository screenshot evidence is under `docs/testing/evidence/BRAND-MINI-SITES/` and `BRAND-JOURNEYS/`; do not mislabel it as the owner's screenshots.

Implementation:

- `app/manufacturers/[slug]/page.tsx`: shared page composition and identity/actions.
- `app/manufacturers/brand-channel-masthead.css`: banner, identity, cards, gallery and responsive styling.
- `app/manufacturers/official-media-library.tsx`: content shelves, playback and photographs.
- `lib/domain/manufacturer-channels.ts`: founding-brand configuration.
- `lib/server/founding-brand-channels.ts`: public brand data resolution.
- `app/brand-channel-guide/page.tsx`: public setup instructions, at `/brand-channel-guide`.
- `lib/domain/channel-studio.ts`: `CHANNEL_ARTWORK_SPECS`.
- `public/studio/artwork-templates/`: downloadable SVG artwork canvases.
- `app/brand-studio/brand-public-profile.tsx`: profile editing.

Current written required artwork: logo 1800×600, safe area 1620×420, transparent PNG up to 4 MiB; desktop banner 2560×1440, safe area 2304×1152, JPG/WebP/PNG up to 10 MiB; mobile banner 1080×1920, safe area 864×1344, JPG/WebP/PNG up to 8 MiB. These are existing values, not approval of their suitability.

Actual banner CSS uses desktop height `clamp(260px, 38vw, 520px)`, tablet `clamp(230px, 48vw, 430px)`, mobile 4:3, and `object-fit: contain`. The portrait mobile input and landscape mobile display are inconsistent. Gallery CSS changes the grid to natural-height columns (3/2/1); images can dominate vertically. Video preview frames are 16:9 with contained artwork. The guide preview still says “Official brand channel” and “Films & photographs” and does not faithfully show the actual identity/actions or the newer optional content setup.

## Failure register and rectification tasks

1. **Treated shared code as proof of a standardised finished page.** Establish one explicit visual contract covering every section and responsive breakpoint. Implement it through shared components/tokens with no brand-specific geometry. Acceptance: compare all four at identical viewports; structural measurements match wherever the same section is populated.

2. **Published an oversized banner with side gutters and poor information hierarchy.** Replace the contradictory sizing rules with one defined desktop and mobile banner treatment. Prepare authentic source artwork for those frames; do not stretch or fabricate images. Acceptance: the banner occupies its specified frame and brand identity/actions follow immediately without excessive empty space. Do not silently change published artwork or content approval.

3. **Upload instructions do not match display geometry.** Update the specification, upload validation, SVG templates, existing-asset compatibility and guide together. Record upload dimensions, display ratio, safe area, formats and limits distinctly. Acceptance: a file prepared using each supplied template produces the documented result. Do not strand existing approved assets when changing validation.

4. **Used an uncontrolled masonry photo gallery.** Replace it with consistent bounded preview tiles and a usable full-image view, retaining original image orientation and files. Acceptance: portrait and landscape photos have the same preview-frame dimensions at a given breakpoint; full originals remain viewable without distortion. No long portrait images stretching the channel layout.

5. **Repeated the banner image in the gallery.** Curate/deduplicate homepage photography against its banner and repeated assets using stable media identity where possible. Acceptance: POF's repeated banner photograph no longer occupies a second homepage slot. Do not delete original media from the library.

6. **Used poorly suited artwork in video tiles.** Audit the actual video orientation separately from its current poster. Select legitimate landscape covers or real video frames for landscape cards; use the established portrait section for genuinely eligible portrait short-form content. A portrait poster alone is NOT proof that the video is portrait. Acceptance: consistent previews with recognisable subjects, no distortion, and truthful media type/orientation. Do not crop the actual film to fix its thumbnail.

7. **Allowed internal/export-style titles onto public cards.** Review every displayed title across all four brands, including “Class Hardy Why Hardy Reel” and “Project X Carbon Hunter 25 Seconds.” Use source-supported editorial titles through the existing approval workflow, retaining source filenames privately. Acceptance: readable factual public titles, no invented claims and no accidental duplicate films created by renaming versions.

8. **Did not keep the guide aligned with the implementation.** Replace the outdated illustrative structure with a faithful representation of the shared page. Explain website/social links, the four actions, video selection limits, retained library, User Experiences and optional update tiles. Acceptance: each instruction maps to an actual Studio control and the resulting public behaviour. No custom layout options.

9. **Left rules fragmented across successive handovers and CSS overrides.** Consolidate the active layout specification and remove contradictory overridden layout rules as part of the implementation. Preserve historical evidence, but clearly mark superseded instructions. Acceptance: a new developer and a new brand can identify one current specification without reconstructing the conversation.

10. **Presented passing tests and prior screenshot checks as sufficient quality assurance.** Add focused visual/functional acceptance of the actual four-brand output and review it before returning work. Acceptance: 320/390/768/1440 widths, keyboard interaction and 200% zoom checked; compare banner, identity, button row, video cards, gallery and footer. Describe whether evidence is local, mocked, real provider or deployed. “All tests pass” must not be used as a substitute for visual review.

11. **Left provider playback failures open.** Existing v107 work improved native playback but did not close Archon desktop buffering or HLS.js provider delivery. Diagnose using current real-provider evidence without weakening origin/security restrictions. Acceptance: required supported browsers load, advance, pause/resume and seek real approved films. Preserve signed playback and publication boundaries.

12. **Permanent watch-page journeys remain incomplete.** Prior inspection recorded 35 public videos with null permanent-page links; missing approved editorial metadata was an inference, not a fully inspected database diagnosis. Verify the actual cause and complete the existing editorial process. Acceptance: eligible approved films have usable permanent pages; private/unapproved items remain inaccessible.

13. **Contact delivery was not verified.** Check form validation, routing, persistence and failure handling in a separate bounded checkpoint; external test messages require applicable explicit authorisation. Acceptance: a controlled test proves the intended route and recovery without exposing recipient details.

14. **Reported completion too confidently and made the owner repeat requirements.** Keep this register current, distinguish implementation from acceptance, and report unresolved issues explicitly. Do not ask the owner to catch obvious defects. Acceptance: every claimed repair has evidence; no “finished”, “launch-ready” or “all browsers working” claim exceeds that evidence.

## Implementation order and ownership

First bounded checkpoint: tasks 1–6 and 8–10 as the coordinated shared presentation/artwork contract, scoped to a reviewable candidate; carry title/data approval dependencies explicitly. Public Experience owns brand presentation; Studios & Operations owns Studio/media workflows; Central Command integrates shared changes and manages publication. Read the current ownership assignment before editing; do not write across another owner's checkout. Do not create four independent designs.

Follow with bounded editorial/title/permanent-page work and the open real-provider playback repair, preserving already completed work. Contact delivery is its own checkpoint. If a single presentation checkpoint becomes too broad, split by dependency while retaining ONE shared specification; do not publish mutually inconsistent guide/Studio/public-page states.

For application changes run `node scripts/cloud-verify.mjs` on Node 22.13+ and appropriate focused checks. Before requested deployment, follow the current AGENTS requirement for a current VPS backup, security checks, deployment verification and real affected-journey acceptance. Record source versus live-data backup scope and restore evidence separately. A successful publish receipt is not readiness evidence. Do not introduce an off-host backup requirement.

## Baseline and safeguards

At report creation, HEAD was `cc358bc` and working tree clean. Other tasks have advanced this repository; recheck before implementation and preserve their work. Latest recorded release is v107, source `c2c9b1a637867ce6be25eeecc0fc095ce8b3ed02`; this report did not requery hosting. Read `HANDOFF-CP-BRAND-JOURNEYS.md`, `HANDOFF-VPS-BACKUP-20261002.md` and `docs/audits/2026-10-02/TNGO-STATUS-REPORT.md` for additional evidence and dependencies.

Existing Site `appgprj_6a8c3d1418188191a3467d4d3b44d2b5`; preserve manifest, DB, BUCKET, history and package-lock. Keep Stripe test-only, imports private by default and publication approvals intact. Do not fabricate client media, claims, testimonials or social content. Shop Now remains the brand website; proposed 9% commission/5% discount is not an activated service. No logo development or replacement in this continuation.

This task saves documentation only. No listed defect was repaired, no application tests were rerun, and no deployment occurred. The owner is not being asked to copy this report or reconstruct earlier statements.

## Paste into the next build task

Read `docs/testing/HANDOFF-BRAND-STANDARD-RECTIFICATION.md` first. Implement ONE standard brand page for all four originals and future brands, with matching artwork specifications, Studio behaviour and setup instructions. Start the bounded shared presentation checkpoint from its failure register; preserve concurrent work and publication safeguards. Exclude logo development. Verify real rendered results before reporting completion and save evidence for every claimed repair. Carry unresolved playback, editorial and contact gates forward explicitly.
