# Independent scoped media-repair review

Exact candidate: 40b10055a8a1cc9ce9141de243bab1ededd66ad1.
Live parent before repair: ee604b6d18f8b00c37dfcccab0acc0293996589d.
Disposition: scoped PASS for Home collapsed-player sizing and Brands public catalogue/player wiring corrections. This permits Command to start the gated exact-source verification process; it is NOT streamed-playback, full-suite, design approval, or completed deployment PASS.

Reviewed complete ee604...40b and 8ef...40b GitHub comparisons. Changed files were exported through the GitHub connector into the managed cloud review snapshot with Git blob SHA validation. No reviewer-authored application fixes. Application endpoint/publication/provider state unchanged; existing public official-media endpoint retains channel verification, active/public-preview, rights/provider readiness and safe-path checks. Existing CourseVideo is reused without resume endpoints, so this Brands wiring does not introduce progress writes.

Earlier FAIL items closed:
- Candidate catalogue verification explicitly reads https://tngo.tv in candidate mode, matching page-route upstream, rather than the empty isolated APIRequestContext origin.
- Acceptance expects orientation-bucketed export groups and retained version IDs, matching component behavior.
- Component partitions landscape versus portrait/short-form BEFORE grouping; retains grouped variants and exposes a labelled version selector.
- selected fallback compiles under the actual TypeScript project. No selected-possibly-undefined error.
- Home replaces conflicting playerSection with homeFramePlayer, stretches player width, and preserves existing player implementation/source wiring.

Independent managed-cloud checks:
1. Full project TypeScript: node node_modules/typescript/bin/tsc --noEmit --incremental false — exit 0.
2. Affected ESLint files — exit 0, zero errors, four next/no-img-element warnings.
3. Existing brand-film-groups tests — 4 PASS, 0 failures/skips.
4. Candidate actual-component regression script against isolated Vinext/Miniflare server — PASS: mixed-orientation Control family retained; alternate-version endpoint requested; preparing item excluded; deliberate 503 produces honest error; Close and Escape restore card focus. Only harness import/Chromium executable launch were adapted to installed managed-cloud tooling; assertions unchanged. No production requests or decode in this fixture.
5. Actual Home route rendered on isolated server at 390/1440/1920: HTTP200 and noncollapsed player. Player outer width/height: 350x197.75, 1344x756.875, 1760x990.875; inner stages: 348x195.75, 1342x754.875, 1758x988.875, preserving 16:9 within rounding. Horizontal positions 20/48/80; headings and player aligned. Actual route evidence is distinct from earlier CSS-only DOM fixture.
6. Source review confirms playback-surface focus exemption in TV controller; mounted video exists before asynchronous CourseVideo stream loading. Component error/close focus tested; physical TV remote and real provider playback remain unverified here.

Limits and mandatory release gates:
- Normal-CA cloud streamed playback remains blocked/unproven. Hosted actual catalogue, every selected version, time progression, pause/seek/end and Home playback checks MUST pass; no certificate bypass or assertion skipping is accepted.
- No claim that current Home/Academy/POF broader design is human-approved or visually faithful. This review is repair correctness only. Video restoration is per latest human instruction.
- Grouped rails retain three slots; this receipt does not assert access to all catalogue entries beyond the rendered groups.
- No full long suite/build rerun by reviewer; hosted exact checkout must pass its required checks before deployment.
- Live current source/version and rollback availability must be freshly inventoried by Command; historical c55 was deleted and must not be assumed available.
- No production writes, workflow dispatch, deployment or main/source branch mutation by reviewer.

This receipt is a docs-only addition on a separate branch based at exact 40b1005. Candidate workflows are unchanged relative to previously inspected ee604/d644; review/** does not match deployment push triggers.
