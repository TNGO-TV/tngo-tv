# Media regression repair — NOT release approval

Application candidate: `40b10055a8a1cc9ce9141de243bab1ededd66ad1` (based on live source `ee604b6d18f8b00c37dfcccab0acc0293996589d`). Review branch: `review/tngo-media-repair-20261017`. No deployment, production database/media mutation, provider-setting or rights change.

## Cause and correction
The deployed Brands `BrandMedia` fetched the official catalogue for images only; both video rails were hardcoded placeholders. This discarded ten already-public, ready playback records. The candidate restores the existing public eligible catalogue, export grouping and signed HLS descriptor contract. It reuses the existing CourseVideo HLS player without a resume/write endpoint; the existing Hardy static record uses native controls. Orientation/short-form bucketing precedes family grouping, so portrait exports remain in Stories. Eligible variants within a family are selectable inside the existing player surface. Component regression fixture verifies both formats, alternate version selection, preparing exclusion, error state and close/focus/Escape. Videos use contain, with close/Escape restoration and native-control keyboard protection. No watch-page links are invented: these catalogue records currently have no public watchPagePath.

| Brand | Films | Short Stories | Honest empty slots |
|---|---|---|---|
| POF USA | Renegade; Revolution Di; Revolution | none | 3 Stories |
| Hardy Rifles | none | Why Hardy Reel; Left Handed Story; Carbon Hunter | 3 Films |
| Archon Firearms | ARCHON HD24P60SEC; Control Resize; VERSATILITY RESIZE | none | 3 Stories |
| Grayboe Rifle Stocks | Eagle | none | 2 Films; 3 Stories |

Titles and orientation derive from actual public catalogue JSON, not invented editorial labels. Three Films/three Stories containers, Flares and four FIT images remain. Accepted structure: Figma JQDhlv08gq6jJj4YgFAU6Q/version2411013607647297212, desktop6:19/phone6:214/TV6:307. Restored real media is the latest explicit human correction to approval-phase placeholders.

Home's zero-sized player was a real CSS collision: generic `.playerSection` grid/padding also applied to the flex template block. A distinct scoped `.homeFramePlayer` retains existing controls/media and makes its stage fluid16:9. Stage measurements: phone348×195.75, desktop1342×754.875, TV1758×988.875; surrounding bordered player350/1344/1760px wide. No footer/content redesign.

## Evidence and limits
- Production build PASS; type check PASS; lint0errors (existing img warnings).
- 24 media/channel focused tests PASS;12 Home/version11 tests PASS. No new full suite run while coding.
-12 Brands viewport checks and3 Home viewport geometry checks PASS, including no horizontal page overflow and fresh TV age-gate/ArrowDown entry.
- Screenshots use actual candidate routes with captured actual public catalogue GET responses. They are isolated DB/default-profile renders, NOT production auth/publication/database proof. Empty Flares is isolated, not a claim about live posts. Actual application dispatches the same public catalogue GET normally.
- Playback NOT PASS: candidate POF player reached the actual live signed descriptor but cloud Chromium reported `stream.mux.com net::ERR_CERT_AUTHORITY_INVALID`, currentTime0. No certificate bypass used. Hardy static upstream request also hit cloud DNS EAI_AGAIN; run stopped rather than claiming success. No signed URLs/tokens or MP4 files retained.
- Home click reached the existing player handler but isolated omitted `/hardy/carbon-hunter.mp4` produced error4/time0. This is NOT successful playback evidence. Complete hosted checkout and trusted browser playback remain required.

## Hosted acceptance (normal CA trust)
Existing release controller copies `scripts/acceptance/brands-placeholder-check.mjs` from exact candidate. That path now checks actual eligible catalogue IDs, all reachable slots, responsive geometry, loaded gallery images, TV focus transition, phone contact and All actions, and real video decode/currentTime, pause, seek and desktop representative end. It also checks Home player visibility, fluid content width, left-aligned heading and16:9 stage at390/1440/1920, and desktop advancing Home playback/pause. It fails on playback error; no fake placeholder success.

Before deployment, start this exact candidate from a COMPLETE hosted checkout on loopback (e.g. `npm run dev -- --host 127.0.0.1 --port 5182 --strictPort`). In a separate temporary directory install Playwright, copy this exact acceptance script, then run:

```sh
TNGO_BRANDS_CANDIDATE_LIVE_MEDIA=1 node brands-placeholder-check.mjs http://127.0.0.1:5182
```

This explicitly labelled candidate mode proxies only catalogue and playback-descriptor GETs to fixed https://tngo.tv using normal CA validation. Browser streams are real provider URLs, never fixture video bytes. No auth cookies or database mutations. The normal production command remains `node brands-placeholder-check.mjs https://tngo.tv`; no proxy. Existing release post-switch failure/rollback guard must remain and use Command-verified current version `b3fc72f8-44ed-430e-9228-2e3cb85ba78e`, not deleted historical versions. Independent exact-source review and trusted playback acceptance required before release.

## POF images: unresolved intended mapping, unchanged
The four current gallery files are distinct: lakeside; compact-rifle-sunset; lever-action-sunset; rifle-industrial. Default hero is mountain-rock. Existing code chooses first four public images after excluding hero. This explains unchanged old selection; it is not byte-identical repetition. No approved per-brand slot map has been supplied to this worker; common approved channel reference is Hardy. No speculative replacement made. Need intended POF asset-to-slot mapping from approved reference.

## Academy/Home reference findings
Academy approved channel-first landing file kHIPs982WkCd7dZ9hFEhUi, node1:858 (Phone1:822/TV1:897), native history version2411047992620617144: Explore channels → Firearms101/RangeDays → courses. Current live source still renders the older marketplace/search/course-plan layout. Earlier release only cleaned banner/trailer copy; it did not implement that structure. Current connector inspection supports structural mismatch, not immutable historical geometry proof. No Academy code change in this repair. Exact approved Home copy/node reference remains pending from Command; only proven player collapse repaired.

## Screenshots
Files are named `{slug}-video-restored-{phone|desktop|tv}.jpg` and `home-player-repaired-{phone|desktop|tv}.jpg`. These show posters and available Play controls, not decoded video frames. Measurements: video-layout-results.json.

| Page | Desktop | Phone | TV |
|---|---|---|---|
|pof-usa|[desktop](pof-usa-video-restored-desktop.jpg)|[phone](pof-usa-video-restored-phone.jpg)|[tv](pof-usa-video-restored-tv.jpg)|
|hardy-rifles|[desktop](hardy-rifles-video-restored-desktop.jpg)|[phone](hardy-rifles-video-restored-phone.jpg)|[tv](hardy-rifles-video-restored-tv.jpg)|
|archon-firearms|[desktop](archon-firearms-video-restored-desktop.jpg)|[phone](archon-firearms-video-restored-phone.jpg)|[tv](archon-firearms-video-restored-tv.jpg)|
|grayboe-rifle-stocks|[desktop](grayboe-rifle-stocks-video-restored-desktop.jpg)|[phone](grayboe-rifle-stocks-video-restored-phone.jpg)|[tv](grayboe-rifle-stocks-video-restored-tv.jpg)|
|Home player|[desktop](home-player-repaired-desktop.jpg)|[phone](home-player-repaired-phone.jpg)|[TV](home-player-repaired-tv.jpg)|
