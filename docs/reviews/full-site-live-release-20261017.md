# Verified full-site release

- Production: https://tngo.tv
- Application/source release: `ee604b6d18f8b00c37dfcccab0acc0293996589d`.
- Release controller: `903e81d441c52ef8b48f0a840a03f0fbec6c16d6`.
- Successful Actions run: https://github.com/zenascapetown-code/tngo-tv/actions/runs/38982958918
- Successful release job: `117247813320`.
- New Worker version: `b3fc72f8-44ed-430e-9228-2e3cb85ba78e`, deployed at 100% on 2026-10-17 00:06:12 UTC.
- Previous Worker: `c55b3938-bd42-47ad-ae21-bd00017fb57a`.

## Validation

Full exact-source cloud verification passed: type checking, lint, all selected test files and production build. Tests: 3,735 total, 3,713 pass, 0 fail, 22 existing skips. No failed test was suppressed. The two prior full-run failures were corrected and independently reviewed in https://github.com/zenascapetown-code/tngo-tv/blob/d0af5ec9091ad896afb68ae32877498be7ff00f4/docs/reviews/independent-home-ee604b6-20261016.md.

Authenticated production configuration and schema compatibility checks passed. Production dependency security check passed. Database export was restored and matched production counts: 147 tables, 11 channels, 76 official channel media rows, 46 media assets, 76 migration records. Database export, exact candidate source archive and checksums were verified on Boston at `/srv/tngo/backups/release-20261017T000536Z`.

Post-switch public regression checks passed. All four brand pages passed phone, desktop and TV viewport journeys (12/12). Full-site desktop/phone route and navigation checks passed (42/42, failures empty). These are public signed-out checks, not proof of authenticated payments, delivery, media playback or physical TV remotes. Video placeholders and existing disabled Follow behavior remain as reviewed.

Command additionally observed the live Home navigation, Brands directory with restored guide/enquiry links, and the rendered POF USA, Hardy Rifles, Archon Firearms and Grayboe pages in Chrome. The four brand hero images and approved structure rendered correctly.

## Historical deployment cleanup

The user authorized deleting all older site deployments, including rollback, only after the corrected site is live and verified. The reviewed cleanup workflow was registered after successful release at main commit `3e5a5983e157995194b2df8aac2910114e235b8d`; its blob is `5411de94f406e419ffcb7d9ed71cb17fed862c29`, with script pinned to `70492f4ad65a9e1e17e0218a83680eed3a95ab2b`.

Cleanup is not yet dispatched at the time of this receipt: Chrome disconnected immediately before dispatch. No historical deployment/version deletion is claimed. A later receipt must record the cleanup dry run, execution ledger and final provider state.
