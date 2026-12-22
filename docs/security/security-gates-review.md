# Security gate review notes

The production dependency audit is enforced at high severity. Compatible development-tool updates and targeted transitive overrides removed the current high/critical findings; the final audit still reports 12 moderate and one low development-only advisory. Production dependencies report zero advisories. This is not a claim that the entire dependency tree has no vulnerabilities. Vinext was not upgraded across a framework boundary.

Gitleaks 8.30.1 is pinned by archive SHA-256 and scans the commits introduced by each PR/push with redacted output. A bounded local full-history scan found 86 pre-existing detections, predominantly fixture strings and historical artifacts. A current-tree scan found existing synthetic fixtures plus an untracked package-cache sample key. No historical credential was printed, reclassified as safe without review, or rotated by this change. The new-commit gate does not claim historical remediation; the owner should separately triage those historical detections using restricted redacted reports. `.gitleaksignore` names two lines of `crypto/chat-core/Cargo.lock`, where the public crate name `libcrux-secrets` is read as a key; every other line of that file and every other rule still applies.

CodeQL JavaScript/TypeScript analysis is a required Verify dependency. Its action is pinned to an exact commit. CodeQL execution and GitHub-hosted workflow permissions still require the first remote PR run; local tests do not substitute for that result.

The backup workflow is independent of deployment and runs only on the repository default branch when `TNGO_BACKUP_SCHEDULE_ENABLED` is true. No backup secret, bucket, scheduler setting, WAF rule or live Turnstile binding was changed in this work. See `d1-backups.md` and `edge-rate-limits.md` for exact owner setup.

Repository PR #483 owns moving release triggers to main. This slice leaves those triggers unchanged; reconcile its Verify additions with that PR without weakening either final success gate. Feature-branch pushes and pull requests do not satisfy the existing promote job's live-branch push condition.
