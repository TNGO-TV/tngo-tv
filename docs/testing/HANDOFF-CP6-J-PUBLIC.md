# CP6-J-PUBLIC — Creators and Shooting Sports destination states

Started clean at `61e4018` on `codex/tngo-public-experience` in `/srv/ammosync/workspaces/tngo-public-experience`. This handoff belongs to the checkpoint commit. All changes are local; no deployment, messages, enquiries, provider changes or production writes.

## Completed

PUB-09: Creators' Carbon Hunter artwork linked to `/#watch`, which can disappear when the homepage Watch section is disabled. It now links to `/watch`, whose explicit featured clip remains Carbon Hunter. Only `app/creators/page.tsx` changes application behavior. Artwork, labels, channel eligibility rules and Studio destinations remain intact.

Three cases added to `tests/public-page-states.test.mjs` verify the featured-film destination against a homepage with Watch disabled and the actual Watch composition; Creators' eligible/empty/error catalogue states and local destinations; and Shooting Sports' anchors, local destinations and planned-programming labels. One test failed against baseline; all 15 focused cases pass after the fix. No reproduced Shooting Sports defect required a source change.

Local-link checks confirm same-page anchor IDs and corresponding repository route files, including the existing dynamic brand/course route patterns. They do not claim those destinations return live 200s or that Studio authorization or Academy course availability is accepted. Mail and external links are not followed; no contact is sent.

## Evidence and validation

`node scripts/cloud-verify.mjs` passed identity, type-check, lint, production build and all 280 tests. Hashes, provenance and before/after counts: `evidence/CP6-J-PUBLIC-validation.json`. Reproduce focused checks with `node --test tests/public-page-states.test.mjs`.

This is actual TS/TSX React server rendering with fixture catalogue responses and substituted header/age gate. Existing CP2 browser typography/navigation and eligibility integration evidence is reused with its original limits. CP6-G/H composition checks continue to pass. CP6-I player evidence is unchanged, including its recorded first-run focus-return failure and passing repeat. No new hydrated, physical-device, hosted, inbox or provider acceptance is claimed.

Changed files: Creators page, public-page-state test, owned route CSV, checkpoint register, this handoff and validation JSON. No shared schema/API/global navigation/auth, migration, dependency/lockfile or hosting changes.

## Integration and remaining work

Central Command integrates this checkpoint after `61e4018` and earlier public commits and owns publication. Fresh Sites metadata reports active status/latest version 78; it does not establish which commits are live. Historical CLI HTTP 403/error 1010 restrictions remain recorded; access policy was not changed.

Open boundaries remain shared optional-section header/footer links, official-library captions, real Stream/physical devices, hosted release verification, actual enquiry delivery and approved help/policy content. Preserve private imports and test-only Stripe.

Continue TNGO Public Experience in its assigned worktree. Read ownership, AGENTS, CHECKPOINTS and this handoff; inspect Git status. Complete one bounded official-library empty-state checkpoint: distinguish a catalogue with no published videos (including image-only responses) from a search with no matches; verify loading/failure/retry and Hardy navigation remain coherent. Reuse CP6-D/I player evidence. Fix only confirmed public presentation defects, keep API/provider contracts with Operations/Central, run focused checks and full verifier for application changes, save evidence/handoff and a local commit, then stop. Do not deploy or send enquiries.
