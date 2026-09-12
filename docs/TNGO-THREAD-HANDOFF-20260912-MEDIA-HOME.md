# TNGO media homepage correction

Superseded by `docs/TNGO-THREAD-HANDOFF-20260912-HOME-CONTINUATION.md`. Do not publish the older prepared archive listed below.

Owner asked the homepage to tell the media-platform story and specified Brands as one attraction leading to the Brands channel homepage. Owner asked to continue with less discussion; existing publication authorization carries forward.

## Changes

- Homepage leads with “The stories. The people. The sport.” and the existing Carbon Hunter mountain-journey photograph instead of the rifle product hero.
- Watch/Follow/Learn discovery links replace the manufacturer strip. Carbon Hunter remains playable and clearly attributed to Hardy Rifles; its player artwork uses the existing film portrait.
- Removed the individual manufacturer grid and its homepage API fetch. One Brands feature links to `/manufacturers`; no individual manufacturer links remain on the homepage. Existing brand logos identify what viewers can find within that channel.
- Brand benefits and proposed embedding/distribution information moved to the Brands channel homepage, which now opens with “Behind the brands.” Its database-backed published-channel filtering remains unchanged.
- Existing sports, creators, Academy, Origin, hunting, events, partner placements and editorial commitments retained. No new programming is claimed available.
- Prevented age-confirmation clicks before React is interactive: button enables after hydration, preserving the existing age requirement and session acceptance behavior.
- No new images or generated assets; previously documented provenance applies. No DB, R2, access, domain or billing changes.

## Verification

- Required `node scripts/cloud-verify.mjs`; final log `/tmp/tngo-media-home-verify.log`.
- `scripts/acceptance/media-home.mjs` verifies actual age-confirmation click, desktop/mobile rendering, image decoding, normal and 200% text layout, one Brands gateway with no individual manufacturer links, Brands destination and actual local Carbon Hunter playback from Watch now.
- Evidence `docs/evidence/20260912/media-home/` includes checks and unobscured homepage opening screenshots.
- Local simulated database has no published brand entries; acceptance checks the directory's honest empty state and unchanged query behavior. Not a new live-brand inventory audit or physical-device acceptance.
- Existing version-11 artwork assertions updated to the intended film portrait, preserving all other prior assertions.

## Ready for publication; approval block

All 237 tests passed; typecheck, lint (65 warnings, zero errors) and production build passed. Publication source push was rejected by automatic approval review: it considers the prior user “publish” specific to Version 71 and requires explicit authorization for this newer release. No push, version save or deployment occurred; Version 71 remains the last confirmed live version. Do not bypass the block.

- Development source: `a541e4d1f2c9d7560cafa96fb6c55d68e3e0fa7a`.
- Native source in `/tmp/tngo-native-release`: `c3fc5dc29b2941942659fad9c6f07297268ffe0c`, not pushed.
- Matching tree: `3e678189c5cf4ef53d5221df8a160c85a6fd3d8a`.
- Prepared archive: `/tmp/tngo-media-home-release.tar.gz`, SHA-256 `352cc5b9588f848c72659adbe912ce25bdf44ef567bb4f0f14d53fc07dd2c77f`. Worker and hosting manifest verified present. Reuse exact source/archive once authorized.
- No owner visual acceptance claimed. Resume publication on explicit approval, then record terminal deployment result. This subsequent handoff commit is documentation only.
