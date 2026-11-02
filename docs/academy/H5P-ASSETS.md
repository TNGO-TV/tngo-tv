# Local H5P asset releases

The Academy keeps its native D1 courses, enrolments, payments and authoritative assessment. The H5P editor capability is private and request scoped. It has no runtime library installation, hub registration, statistics, exports or learner-result authority.

`h5p-source-lock.json` pins 67 content/editor dependency libraries and two framework source archives by immutable Git commit and SHA-256. Discovery tags are provenance only; preparation never resolves a moving tag or branch. The content libraries target core API 1.27, matching the pinned server. Interactive Video is 1.27.9, Question Set is 1.20.31 and Course Presentation is 1.26.3. Newer superficially compatible Course Presentation tags pull an editor requiring core 1.28. The editor framework is pinned to source commit `3bec2594356cf1be4e6401f7e7e557650720aa9b`: the latest published tag lacks the cropper asset requested by the server. Actual browser acceptance remains required for this combination.

Run on the VPS from the repository root with Node 22.23.4 or newer. Choose new scratch directories; both commands refuse to replace an existing output:

```sh
node scripts/h5p-prepare-assets.mjs --lock docs/academy/h5p-source-lock.json --workdir .sites-runtime/h5p-prepared
node scripts/h5p-stage-assets.mjs --lock docs/academy/h5p-source-lock.json --sources .sites-runtime/h5p-prepared/sources --archives .sites-runtime/h5p-prepared/archives --output .sites-runtime/h5p-staged
TMPDIR="$PWD/.sites-runtime/tmp" node scripts/acceptance/h5p-staged-release.mjs .sites-runtime/h5p-staged .sites-runtime/h5p-staged-acceptance.json
```

Preparation downloads only the public archives named in the lock, verifies their hashes and extracts into a new private directory. It rejects links, duplicate names, paths escaping the archive root and oversized decompression. Thirteen libraries need browser bundles: preparation runs `npm ci --ignore-scripts --no-audit --no-fund`, then the upstream build, using each original lockfile. It rejects a changed lockfile or missing build output. Dependency installation and compiler logs stay in scratch. Application dependencies and its `package-lock.json` are unchanged.

Staging accepts trusted locally built sources. It is not a cryptographic proof that a compiler produced a particular bundle: preserve the preparation receipts and review the resulting release bytes. Staging checks source archive hashes, exact library metadata, core compatibility, declared and semantic interaction dependencies, required framework files and size/path limits. It excludes development dependencies, source maps and build configuration, preserves license/notice files and hashes every emitted file. The release ID hashes the canonical release descriptor and source lock identity. Each object has its intended R2 key under `objects/academy/h5p/libraries/<release ID>/`; `framework/core` and `framework/editor` are separate from content libraries within that namespace.

The acceptance command uses isolated local D1 migrations and R2 bindings. It verifies framework files and every library byte, then asks the actual upstream editor for all three main-library semantics/dependency graphs and its required framework model. Test fixture accounts and courses stay in the local database. It writes no production resources.

These tools do not upload or deploy. A local staged release is not an accepted Academy feature. Runtime endpoints, TNGO styling, browser authoring, immutable publication review, signed Mux playback, learner player and authoritative D1 assessment still need completion and acceptance. Embedded upstream interaction types that use external services must not become enabled provider integrations. Preserve upstream licenses while removing vendor branding from the product UI. No demonstration course content or external example media is imported.
