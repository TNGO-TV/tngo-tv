# Fresh original verification — 11 September 2026

Version 63 owner-only hosted HEAD inspection verified all 41 catalogued original objects present with matching sizes; no video body downloaded or moved to the VPS. The 40 brand originals total 5,007,016,635 bytes; the additional system test is 67,097 bytes. Checksums were not recomputed. See docs/evidence/20260911/backend-recovery/provider-checks.json. Unreferenced bucket objects are outside this catalogue check. Older “R2 HEAD unverified” statements below are historical and superseded.

---
# TNGO existing media inventory — 11 September 2026

Version 62 preserved. Read-only inspection; no new uploads, publication changes, code changes or deployment.

## Verified current results

| Brand | Public videos | Stream HLS manifests confirmed | Static preview HEAD |
|---|---:|---:|---:|
| Archon Firearms | 10 | 10 | 0 |
| Grayboe Rifle Stocks | 6 | 6 | 0 |
| Hardy Rifles | 21 | 20 | 1 |
| POF USA | 3 | 3 | 0 |

All 39 Stream playback endpoints returned 200 and their signed HLS manifests returned 200 with #EXTM3U. Stream IDs are saved in the detailed JSON. Signed URLs/tokens were not persisted. One film, Project X Carbon Hunter 25 Seconds, uses /hardy/carbon-hunter.mp4; HEAD returned HTTP/2 200. No segments or whole video files downloaded. This proves playback entry/manifest availability, not complete-film decoding or R2 original presence.

Current live D1 transfer inventory: 37 videos, 4,969,533,398 recorded bytes, all 37 have recorded SHA-256 values. Exact source-path mapping: Hardy 21, Archon 10, Grayboe 6. All transfer rows still have rights_hold, a historical transfer-stage state; current public catalogue and gated playback demonstrate separate later public approvals. Do not republish to change this transfer label. POF has three public videos without matching rows in this transfer table. No inferred original filename, size or checksum is assigned to those three.

The public catalogues also list 23 images (Hardy 6, Archon 6, Grayboe 6, POF 5). These are not counted as instructional videos or reconciled to the original asset table.

## R2 verification remains incomplete

September 9 metadata reports 40 r2_owned originals / 5,007,016,635 bytes plus one r2_private_test asset. This is historical metadata, not a new object inventory. No R2 object has been freshly HEAD-checked in this run. Actual absent objects: undetermined; do not label inaccessible objects missing. Current original object keys and full media-asset verification states could not be read through the available authenticated routes.

Three historically missing checksum records remain separate from presence checks:

- asset_80ffd4c3-8a0e-4397-8aa2-f7b29a51627e
- asset_d0097b75-d0a7-4438-b0a6-76ab8106829a
- asset_edd770b5-720b-4e58-8c79-3f452fd1a199

Their filenames were not established in this run. The count matching the three POF videos does not prove identity. No full-file rehash was attempted.

## Exact access barriers and existing mechanisms

- GET https://tngotv.com/api/studio/media-review with Origin https://tngotv.com: 401 AUTHENTICATION_REQUIRED, “A signed-in owner is required.” Needs an owner website session usable by this task; this is not evidence of a bad R2 token.
- GET /api/v1/official-channel-media/official_media_93be5815878deaf09e3eb97a/source: same 401. Source inspection shows that route is retired and returns 410 even after owner auth; do not revive it or make private originals public.
- Existing lib/server/storage.ts uses the hosted BUCKET binding. Existing verify-archive and attach-upload code performs server-side HEAD checks, but those mutation workflows must not be called merely for inventory. Existing owner media review/intake and brand private playback routes were inspected before considering anything new.
- Sites read_database_overview returned names only through episodes, omitting media_assets and media_uploads despite reporting omitted_tables=0. The tool requires exact names returned by overview; no guessed table read or SQL bypass was attempted. Sites Settings database viewer is the fallback, but no controllable authenticated browser session is exposed in this task.
- Clerk management session expired in the preceding milestone. That is distinct from owner website sign-in and from Stream access: 39 real Stream manifest requests succeeded here. No account/credential recreation or access-policy changes.

## Course mapping and next steps

Exact matches: all 37 transfer records join to the existing Hardy/Archon/Grayboe public films by media ID. POF has three independently listed public films. These can be watched through the existing brand/channel pages now.

Academy: no exact filename/title matches for Reloading – Beginner, Get PRS Ready, Be Prepared: Protecting Your Castle, or Firearms 101 / Safe Storage / Responsible Ownership / Critical Gun Care in the inspected catalogue. Hardy’s Class Hardy titles and mechanical features are brand films, not evidence of the owner’s Academy trailers. Do not attach them as courses without the owner’s identification and rights review. Coverage of unlisted private assets is incomplete, so the Academy trailers are not yet proven genuinely absent. External-folder request is deferred until owner-access inventory can establish that.

Next: use an authorized owner session / Sites Settings to retrieve the complete asset mapping, then perform read-only server-side HEAD checks for each exact stored object key. Record presence and actual size; hash absence separately. Verify any candidate Academy trailers with the owner before attachment. The September 9 private technical reservation remains separate and unresolved; use its existing Check upload connection action, never a duplicate reservation.

## Detailed current public films

Original object key is unavailable for every row below until the owner-access inventory is completed. Full filenames, transfer paths, sizes, recorded hashes, Stream IDs and verification distinctions are in docs/evidence/20260911/media-inventory/combined.json.

| Brand | Public title | Original filename | Recorded bytes | Playback |
|---|---|---|---:|---|
| Hardy Rifles | Class Hardy Why Hardy Reel | Class Hardy_Why Hardy Reel.mp4 | 117401877 | HLS manifest 200 |
| Hardy Rifles | Hardy Action | Hardy Action REEL SPEC.mov | 147760944 | HLS manifest 200 |
| Hardy Rifles | Hybrid Bolt Head Changing | Hybrid Bolt Head Changing REEL SPEC.mov | 109758008 | HLS manifest 200 |
| Hardy Rifles | Left Handed Story | Left Handed Story REEL SPEC.mp4 | 67807202 | HLS manifest 200 |
| Hardy Rifles | Primary Extraction | Primary Extraction REEL SPEC.mov | 89839638 | HLS manifest 200 |
| Hardy Rifles | Attaching Barrel @jaesmithy filmed by @timschulpen | Attaching Barrel @jaesmithy filmed by @timschulpen.mov | 250094782 | HLS manifest 200 |
| Hardy Rifles | Hybrid under logs with @jaesmithy filmed by @timschulpen | Hybrid under logs with @jaesmithy filmed by @timschulpen.mov | 27640562 | HLS manifest 200 |
| Hardy Rifles | Jard Matthews @aussiedeerhunter | Jard Matthews @aussiedeerhunter.mov | 55781690 | HLS manifest 200 |
| Hardy Rifles | Barrel Extension + Butress thread machining | Barrel Extension + Butress thread machining.mov | 85159887 | HLS manifest 200 |
| Hardy Rifles | CCM.Hawk Eye | CCM.Hawk Eye.mp4 | 76320130 | HLS manifest 200 |
| Hardy Rifles | Firing pins | Firing pins.mov | 38629335 | HLS manifest 200 |
| Hardy Rifles | Hybrid walk through off the shelf | Hybrid walk through off the shelf.mov | 39322995 | HLS manifest 200 |
| Hardy Rifles | Journey of a receiver Part 1 | Journey of a receiver - Part 1.mov | 64985754 | HLS manifest 200 |
| Hardy Rifles | Journey of a receiver Part Two | Journey of a receiver - Part Two.mov | 133141866 | HLS manifest 200 |
| Hardy Rifles | Project X Carbon Hunter 25 Seconds | Project X Carbon Hunter 25 Seconds.mov | 23767767 | Static MP4 HEAD 200 |
| Hardy Rifles | South Island Rifle Walkers Project X 300PRC | South Island Rifle Walkers Project X 300PRC.mov | 29958944 | HLS manifest 200 |
| Hardy Rifles | Class Hardy Project X Hunter | Class Hardy_Project X  Hunter.mp4 | 143152401 | HLS manifest 200 |
| Hardy Rifles | Class Hardy Project X Carbon Hunter | Class Hardy_Project X Carbon Hunter.mp4 | 144109936 | HLS manifest 200 |
| Hardy Rifles | Class Hardy Project X Unboxing | Class Hardy_Project X Unboxing.mp4 | 176386896 | HLS manifest 200 |
| Hardy Rifles | Hybrid Unboxing | Hybrid Unboxing REEL SPEC.mov | 112537092 | HLS manifest 200 |
| Hardy Rifles | Hybrid Walk Through | Hybrid Walk Through REEL SPEC.mov | 111061143 | HLS manifest 200 |
| Archon Firearms | ARCHON HD 24P 30SEC | ARCHON_HD_24P_30SEC_FINAL.mp4 | 413090419 | HLS manifest 200 |
| Archon Firearms | ARCHON HD 24P 60SEC | ARCHON_HD_24P_60SEC_FINAL.mp4 | 862597908 | HLS manifest 200 |
| Archon Firearms | ARCHON INSTA 24P 60SEC | ARCHON_INSTA_24P_60SEC_FINAL.mp4 | 821033427 | HLS manifest 200 |
| Archon Firearms | Control portrait3 | Control  portrait3.mp4 | 79654126 | HLS manifest 200 |
| Archon Firearms | Control prechod 1 | Control prechod_1.mp4 | 75861958 | HLS manifest 200 |
| Archon Firearms | Control prechod 2 | Control prechod_2.mp4 | 75852827 | HLS manifest 200 |
| Archon Firearms | Control Resize | Control Resize.mp4 | 143433723 | HLS manifest 200 |
| Archon Firearms | Hero 25s | Hero-25s-V02.mp4 | 27257751 | HLS manifest 200 |
| Archon Firearms | VERSATILITY portrait | VERSATILITY  portrait.mp4 | 69067592 | HLS manifest 200 |
| Archon Firearms | VERSATILITY RESIZE | VERSATILITY - RESIZE.mp4 | 87041378 | HLS manifest 200 |
| Grayboe Rifle Stocks | grayboe logo reveal custom nation | grayboe-logo-reveal-custom-nation.MOV | 4447874 | HLS manifest 200 |
| Grayboe Rifle Stocks | Eagle | Eagle DRAFT 2.mp4 | 24931108 | HLS manifest 200 |
| Grayboe Rifle Stocks | GRAYBOE FLAGSTAFF THE TACTICAL NATION | GRAYBOE-FLAGSTAFF-THE-TACTICAL-NATION.mp4 | 40103989 | HLS manifest 200 |
| Grayboe Rifle Stocks | GRAYBOE PHOENIX 2 THE TACTICAL NATION | GRAYBOE-PHOENIX-2-THE-TACTICAL-NATION.mp4 | 151192112 | HLS manifest 200 |
| Grayboe Rifle Stocks | IMG 1455 (2) | IMG_1455 (2).MOV | 4447874 | HLS manifest 200 |
| Grayboe Rifle Stocks | THE UNIVERSAL MINI CHASSIS GRAYBOE THE TACTICAL NATION | THE-UNIVERSAL-MINI-CHASSIS-GRAYBOE-THE-TACTICAL-NATION.mp4 | 44900483 | HLS manifest 200 |
| POF USA | POF USA Renegade | Not available | Unknown | HLS manifest 200 |
| POF USA | POF USA Revolution Di | Not available | Unknown | HLS manifest 200 |
| POF USA | POF USA Revolution | Not available | Unknown | HLS manifest 200 |
