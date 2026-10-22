# TNGO cloud development

## Scope

The live application, database, object storage, and video encoding already run
in the cloud. This setup concerns the development agent and validation jobs.
Adding a remote checkout does not create another Site or change `tngotv.com`.

The existing Sites source repository remains the release repository. The private
GitHub development mirror must preserve its history and hosting identity.
Do not put TNGO in the unrelated LOKD or AmmoSync repositories. Do not enable
automatic production deployment merely to enable cloud development.

## Environment configuration

- Linux, Node.js 22 (minimum 22.23.4), with Bash, curl, flock, GNU timeout, and sha256sum.
- Repository root as the working directory; no laptop or OneDrive paths.
- Setup command: `npm run install:ci` (the existing bounded lockfile install).
- Agent validation command: `node scripts/cloud-verify.mjs`.
- No production secrets are required for installation, build, lint, or tests.
- Keep production Stripe, Cloudflare, signing, database, and storage credentials
  out of this build-only environment.
- Setup needs access to the package sources in `package-lock.json`, normally
  `registry.npmjs.org`. Keep agent-phase internet off for the first build check.
- If a cached environment's lockfile changes, repeat the bounded install once
  before validating. Do not run overlapping installs or retry indefinitely.

The existing Linux install/build scripts remain unchanged. The validation
entry point also works with already-installed native Windows dependencies,
without opening PowerShell windows or using shell-specific environment syntax.
Its checks are sequential and fail on a nonzero exit, timeout, or empty test list.
The build writes ignored local artifacts only; no database migrations are applied.

## Connection status (2026-09-05)

The dedicated private GitHub repository is `zenascapetown-code/tngo-tv`.
It is included in the OpenAI GitHub app's selected-repository installation.
The saved Codex Cloud environment is `TNGO TV`, ID
`6a9bf5eb4c8081918b1a85aee22f0f86`, connected to that repository.
The environment selects Node.js 22 and requires at least version 22.23.4.
Agent-phase internet is off; no production secrets have been added.

Source transfer and remote validation remain pending. Creating the environment
does not constitute a successful cloud run. Reuse this repository and environment;
do not create replacements. Keep the existing Sites repository as the release
destination until a deliberate, verified source workflow is established.
Never paste source-repository credentials into a task.

## First remote acceptance test

1. Confirm the remote checkout contains the intended TNGO commit and the exact
   `.openai/hosting.json` Site identity; record the commit hash in the result.
2. Run the setup command on a fresh Linux cloud environment.
3. Run `node scripts/cloud-verify.mjs`. Save its type-check, lint, production-build,
   and complete-test results in the cloud task log. Report any warnings honestly.
4. Verify the task is actually running remotely before disconnecting the laptop.
   Reconnect after completion and check that the same task finished without it.
5. Confirm no deployment, publication, production database writes, secret changes,
   or new Site creation occurred.

Only after those steps pass can development be described as verified to continue
with the laptop off. Media-job orchestration is a separate runtime change; these
files do not create a durable queue or an always-on background agent.

Configuration reference: [official cloud environment documentation](https://learn.chatgpt.com/docs/environments/cloud-environment).
