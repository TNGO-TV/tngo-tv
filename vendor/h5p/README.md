Pinned H5P runtime assets

runtime.zip contains the exact 2,613 staged runtime files for release
06ad025a6c9cb37769f8a73fe30e2d14854202f043622b60135eac1fda86745d.
Every file is checked against lib/server/h5p/release.json before use. Original
licence files are retained in the archive. No course content is included.

Corresponding upstream source repositories, commits, archive hashes and original
lockfile build commands are in docs/academy/h5p-source-lock.json. Existing scripts/h5p-prepare-assets.mjs and
scripts/h5p-stage-assets.mjs reproduce the release; browser-engine evidence is
in docs/testing/evidence/H5P-ASSETS-20261102. The GPL server dependency and its
licence are declared in package-lock.json. This archive is used only for local
acceptance/staging, and does not upload anything to production.
