# Social verification provenance

> Historical record. Figma was retired on 6 Dec 2026 (see docs/handoff/decisions.md). Every Figma instruction, frame reference or Figma check in this file is void.

## Completed full run before SOCIAL-05

Cloud-only, Node 22.23.4. This was a working-tree verification, not a clean checkout or an exact-head GitHub CI result. It started with the review corrections later committed as `9843367b6984dc6e13dd92a0a855ecd4347e154c` and completed with local HEAD `402ee387f163b833a97bf45604a8e2d9d3f7272f`. The latter adds browser evidence/script documentation, not application changes. The community flag was temporarily toggled for the separate Part A browser check during the test phase and restored; the built Part B configuration was enabled. Do not label this an independent full run of Part A.

Command (PATH selected `/workspace/.tools/node-v22.23.4-linux-x64/bin`):

```sh
TNGO_TEST_CONCURRENCY=2 TNGO_TEST_TIMEOUT_MS=2400000 node scripts/cloud-verify.mjs
```

Result: identity, type-check, lint, production build and full suite passed. **3,825 passed, 0 failed, 23 skipped; 3,848 total**, duration 1,029,592.56007 ms. The broadcast sink-timeout passed within this run; no broadcast code or assertion was weakened. Full log remains `/tmp/social-review-full-verify.log`, SHA-256 `bdc3751c66de7eb545feab4d61769494bb4ce9bb7375f9d61d233bf1bd19a342`. Corresponding remote code/evidence heads were PR32 `34c95f915e814ae24259ff1a81182db0e6820949` and PR33 `8b4ed1d31eddf5c17490de21af618650ced04988`; their Git histories differ from local history.

This completed result supersedes the earlier 3,822-pass / 2-failure / 23-skip checkpoint and the README's previous pending wording. It predates SOCIAL-05 and does **not** certify the later correction's full suite or its exact-head CI.

## Later SOCIAL-05 correction

Part B code/test revision: `1427bde7ed1d36618637f3387c1e0f84e6e61ea5`. Notifications now require the final reaction INSERT's D1 result to report `meta.changes === 1`. The preceding opposite-reaction DELETE is never used to infer insertion. Hit/Miss/Flip preferences, visibility/block checks, private Bunker and removal behavior stay intact. Part A has no Story endpoint and receives provenance changes only.

Before the fix, the new isolated retry regression failed with `3 !== 1`: three identical requests produced three notifications. After correction, the focused suite passed **14/14**, zero failures/skips. The cases retry identical Hit and Flip requests, verify one reaction and one notification per insertion, then remove/reinsert and retry again. Existing preference, block and destination cases still pass.

Commands (same Node PATH):

```sh
node --test --test-name-pattern='Identical Story' tests/social-community.test.mjs  # red, before fix
node --test tests/social-community.test.mjs tests/social-phase1.test.mjs        # 14 passed, after fix
node node_modules/typescript/bin/tsc --noEmit                                  # passed
node node_modules/eslint/bin/eslint.js lib/server/social-community.ts tests/helpers/social-fixture.mjs tests/social-community.test.mjs  # passed, no warnings
```

These checks ran on the working-tree bytes committed as the revision above. No later full-suite run or build is claimed for this bounded API correction. No status-only tests were rerun. Exact correction-head CI remains a separate requirement.

## Holds

PR #32 and #33 are merged into `claude/integrate-lanes-20261009` (tip includes merge `353b07cab806d03a17bc0bc4696954edea93a0e1`). Exact-head Verify and Brands Lighthouse succeeded on that tip; deploy remains a separate coordinator concern and failed on that push.

Remaining acceptance holds (not source defects): approved icons HTTP403, missing private provider credentials and native media/deletion acceptance, populated Figma/journey parity, and owner confirmation of the Settings status copy `Unsaved changes` under OWNER-DEFAULTS. Migration slots 76–83 are registered on tip (Watch 76/77, Home 78, Academy 79/80, Social A 81, Brands 82, Social B 83). No secrets, denied-access workarounds, workflow changes/invocation, merge or deployment from this review lane.
