# Bot order — TNGO TV only

This job is independent. TNGO TV has its own repository and its own Cloudflare worker. Do not mess with anything else.

## Allowed

- Repository: `zenascapetown-code/tngo-tv` only.
- Checkout path on the machine: `/srv/ammosync/workspaces/tngo-tv-current`. That path is where the checkout sits. It is not the AmmoSync product and not a reason to touch AmmoSync.
- Existing Site / worker identity already in `.openai/hosting.json`: project `appgprj_6a8c3d1418188191a3467d4d3b44d2b5`, D1 binding `DB`, R2 binding `BUCKET`. Reuse it. Do not create a Site, worker, D1, or R2.
- Expected local commit: `968a594` (`Consolidate complete platform and social origin handover`), clean tree.

## Forbidden

- AmmoSync, LOKD, Custom Nation, tngo-media, tervory-base, or any other repository.
- A new Cloudflare worker, a new Site, a wrangler publish, or a Grok Bot deploy.
- Force-push. Reset. Replacing the local tree with GitHub main `1d825498` (5 Sep 2026). That snapshot is behind v90–v102.
- Changing `tngotv.com`, production secrets, Stripe, or database data.
- Merging branch `p0-p1-tv-base` (`84d2a35`) as if it were the source lock. That branch is a note only.

## Steps

1. `cd /srv/ammosync/workspaces/tngo-tv-current`
2. `git status` and `git rev-parse HEAD`. Stop if HEAD is not `968a594` or the tree is dirty.
3. Confirm `origin` is `zenascapetown-code/tngo-tv` and `.openai/hosting.json` still has project `appgprj_6a8c3d1418188191a3467d4d3b44d2b5`. Stop if either differs.
4. `git push origin HEAD:main` only if it fast-forwards. If rejected, stop and report. Do not force.
5. Reply with the GitHub SHA, branch, and confirmation these files are on that SHA:
   - `docs/testing/HANDOFF-CP-COMPLETE-PLATFORM-20261004.md`
   - `docs/testing/HANDOFF-CP-COMPLETE-PLATFORM-20261004-FILES.csv`
   - `docs/testing/HANDOFF-CP-COMPLETE-PLATFORM-20261004-SOURCES.json`

No deploy after the push.
