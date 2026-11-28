# TNGO TV development

**Read first: docs/handoff/HANDOVER.md, docs/handoff/owner-orders-2026-10-27.md and docs/handoff/decisions.md. Where they disagree with anything below, they win.**

## Current owner direction - 8 October 2026

The owner's current instruction is to complete the existing approved build, checkpoint and continue. Complete the original feature acceptance criteria; do not treat an arbitrary lane boundary or a checkpoint as a reason to stop. Routine implementation, tests, fixes and integration are already authorized. Do not ask the owner to repeat permission. Tool-enforced authorization remains in force; do not bypass an actual rejection.

TNGO Command (chat 01a0d5d8-1054-7e53-aa75-11d9b2421801) owns current integration and release. Current next15 development uses the assigned isolated VPS worktrees under /srv/ammosync/workspaces/tngo-next15-*-20261008. Shared-file and migration ownership coordinates concurrent edits; it does not reduce the agreed feature scope. Implementation owners report dependencies and continue independent work, with Command integrating shared changes.

Production runs on the existing Cloudflare Worker at https://tngo.tv, the only TNGO site (owner, 27 Oct 2026). There is no test site. The legacy Site identity in this repository is preserved for source compatibility. Never deploy generated placeholder bindings or copy production secrets into testing.

Use VPS-only source, builds, tests and backups. Preserve the approved design and existing application, actual tenant isolation, review/publication controls and test-only payments. Do not invent unselected tariffs or count scaffolding as completion. Record implemented, tested, integrated and deployed states separately. No unfinished next15 change is a production release.

This current direction supersedes the historical requirement below to stop after each checkpoint and move into a new chat, and supersedes its outdated task IDs/workspace assignments. Keep historical decisions for context; do not start replacement tasks or duplicate the existing build.

Continue this existing application; do not scaffold a replacement Site.

- Site ID: `appgprj_6a8c3d1418188191a3467d4d3b44d2b5`.
- Public domain: `https://tngo.tv`.
- Preserve `.openai/hosting.json`, D1 `DB`, and R2 `BUCKET`.
- This repository is independent of AmmoSync and LOKD. Do not use their source,
  storage, credentials, jobs, or repositories for TNGO.
- Use repository-relative paths. A cloud checkout must not require OneDrive,
  a Windows user profile, or the owner's laptop.
- Check the current commit, working tree, and existing Site before changes.
  Preserve unrelated work and never force-push or reset existing history.

## Setup and verification

Use Node.js 22.23.4 or newer on Linux (21 Oct 2026 security release). The saved cloud environment selects Node.js 22.
Preserve `package-lock.json`.
For a fresh cloud checkout, run `npm run install:ci` once and wait for completion.
Do not copy a local `node_modules` directory into a cloud environment.

Run `node scripts/cloud-verify.mjs` for the Site identity check, type-check,
lint, production build, and complete test suite. It runs from the repository
root regardless of the caller's working directory and stops on the first failure.
It does not deploy, apply database migrations, import media, or require production
secrets. See `docs/cloud-development.md` for environment and acceptance checks.

## Data and publication boundaries

### Owner deployment requirement — 2 October 2026

When the owner says deploy, include a current VPS backup, security checks,
deployment verification and real acceptance of the affected customer journeys.
Do not treat a successful hosting receipt as proof that the site is secured or
ready. Record source and live-data backup scope, restore verification, release
identity and unresolved defects separately. The owner explicitly requested VPS
backup only; do not introduce an off-host destination requirement or expand
backup storage scope without instruction. If a required production backup
operation is blocked by approval review, finish authorized local work, remove
staged temporary authority and state the exact remaining permission needed.

- Production runs on Cloudflare; keep credentials in hosted secret settings,
  never in source, Git URLs, logs, task prompts, or browser storage.
- Build checks use local simulated bindings, not the production database.
- Stripe remains test-only until an explicit launch instruction.
- Preserve official brand/editorial separation and publication approval.
- Imported content is private by default. Do not automatically publish or syndicate.
- Google Drive is read-only import material, not permanent video delivery.
  Always exclude `01. Strategy` and both Grayboe
  `Letter of Demand Edco Services (Pty) Ltd .pdf` files.
- Do not fabricate brand media.
- Do not change domain recovery, access policy, billing, or live infrastructure
  as a side effect of development-environment setup.
- Release only the validated source to the existing Site through its supported
  hosting workflow and the user's applicable publication authorization.

## Checkpoint handoffs

The owner requires one bounded testing-readiness checkpoint per Codex task.
Follow `docs/testing/CHECKPOINTS.md` and the latest `HANDOFF-CP*.md`.
At each checkpoint, save evidence and a concise handoff, then end the task and
continue in a new task. Do not carry the entire testing plan through one long task.

## Three-owner assignment — owner instruction, 13 September 2026

The owner has split TNGO into three implementation tasks and designated `01a09bd1-d0db-75d2-9653-94ce20b75be0` as Central Command. Read `/srv/ammosync/workspaces/ammosync-housekeeping-v51/docs/coordination/tngo-owners/OWNERSHIP.md` before work. It defines Public Experience, Academy & Accounts, and Studios & Operations ownership and supersedes the former single broad implementation mandate. Use only the workspace assigned to your owner. Preserve existing histories and completed work. Central Command integrates shared files/migrations and owns production publication; implementation owners prepare local commits, evidence and handovers. Keep existing private imports, test-only Stripe and provider boundaries.

## Server logging

Use `logError(scope, error, context)` when an operation fails.
Pass the caught exception to record its redacted message, stack and up to two causes.
Use `logEvent(scope, context)` for normal operational events.
Choose a fixed scope such as `page.render` at the call site.
Pass the current Request as `context.request` for correlation, method and pathname.
Supply an HTTP status as `context.status` when available.
Keep credentials, message bodies, personal data and raw error text out of logs.
