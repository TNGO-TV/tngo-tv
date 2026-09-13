# AA14 — Private media submission UI

Clean baseline `018e230`; second of three checkpoints requested in this task. Site metadata observed active/latest version 78 at task entry. No application fix, deployment or video transfer.

**36 passing observations** at 390×900 and 1440×900: four draft roles; three locked course states; trailer/video-only destinations; required inputs; 400/403/409/429/503 reservation errors retaining file, rights, destination, version and identical retry request/key; changed destination producing a new key; recorded reservation without upload URL; keyed course reset; and list-error refresh recovery. No uncaught errors or horizontal overflow observed. Mobile conflict screenshot inspected.

The current CourseMediaPanel runs with the same course-key boundary used by Course Studio and synthetic API responses. The selected file contains labelled fixture text, not playable or brand video. No response supplies an upload URL, so tus transfer never starts. This establishes reservation/form behavior only, not resumable transfer, processing, actual provider limits, API identity/CAS, persistence or rights approval. Existing handler/media tests remain complementary. Global/owned CSS is bundled directly by esbuild, not the full production rendering pipeline.

The first harness run used an overly exact music-rights label locator; correcting the locator produced the final passing run. No application defect was involved. `scripts/acceptance/academy-aa14.mjs` uses the AA13 panel runner; optional `TNGO_PLAYWRIGHT_MODULE`/`TNGO_EVIDENCE_DIR`. Chromium required process-sandbox escalation. Full verifier passed identity/typecheck/lint/build and **49 test files**, 68 existing lint warnings/zero errors. Final selector adjustment passed focused lint and browser rerun. Evidence/hashes: `evidence/AA14/`.

No shared helper/API/schema/migration/dependency/provider/hosting changes. Next AA15: media review, technical-check, connection-inspection and private-draft attachment controls with synthetic responses. Successful real review/recovery/publication stays outside fixture acceptance and under Central Command coordination.
