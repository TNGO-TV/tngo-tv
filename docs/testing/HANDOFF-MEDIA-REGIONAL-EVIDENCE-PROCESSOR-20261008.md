# Offline regional playback evidence processor — 8 October 2026

Concrete implementation gap: the regional acceptance plan enumerates 80 samples per activated provider and measurement fields, but the existing browser runner only records local decode/pause/close. No code checked submitted regional matrix coverage or calculated reproducible startup/rebuffer/error/usage summaries.

Added `scripts/lib/regional-playback-evidence.mjs` and the file-only CLI `scripts/acceptance/summarize-regional-playback.mjs`. They do not launch a browser, use credentials, call a network/provider, create resources or mutate media. The processor validates submitted declarations and their matrix slots. It does not independently authenticate location/device evidence and explicitly returns `provenanceIndependentlyVerified:false` and `acceptanceDecision:requires_review`, even when every slot is present.

The processor enforces selected providers, exact known city/device/network/fixture IDs, 1-based repetition slots, unique sample IDs and non-duplicate eligible matrix cells. Missing cells remain explicit. Fixture coverage is reported separately because the saved 80-sample plan does not multiply its matrix by all three fixtures. Local fixtures and simulated devices are excluded from actual regional coverage. Shaped networks are allowed only under the labelled shaped profile. A real mobile Safari declaration requires Safari/iOS; a WebKit simulation cannot claim the real-device slot.

Sample schema is the `keys` list in the library. Every key is required and unknown keys are rejected, including accidental playback URLs/tokens. It extends the existing measured fields with sample/cell IDs, canonical UTC observation timestamp, actual-versus-fixture/device/network declarations, runner ID and SHA256 references to location/device/network evidence. Hash references are not proof of authenticity; reviewers must inspect their underlying evidence separately. Do not invent values to fill missing observations. Samples with incomplete required evidence must remain outside the submitted complete-record file until collected.

`startupError` is null for a successful start; otherwise it is a bounded error code and startup time is null with zero watch/rebuffer. Playback/seek/rendition/caption/audio/token checks use pass/fail/not_run. `watchSeconds` means total observation window including buffering; rebuffer ratio sums rebuffer seconds over those windows. Startup p95 uses nearest rank over successful starts, alongside explicit attempt/success/failure counts so failed starts do not disappear. Per-location/device/network groups prevent overall averages from concealing coverage gaps. Usage is per-sample measured delta: input bytes/seconds/minutes remain separate, delivery bytes are summed, and no customer tariff or cost estimate is inferred. Do not submit cumulative account counters as per-sample deltas.

Offline invocation, when actual recorded files are available:

```sh
node scripts/acceptance/summarize-regional-playback.mjs docs/testing/NEXT15-REGIONAL-ACCEPTANCE-20261008.json /path/to/recorded-samples.json cloudflare_stream
```

The CLI reads bounded JSON files and writes its summary to stdout; it does not overwrite evidence. No sample file claiming real measurements was created. Six focused source test cases use explicitly synthetic declarations for missing data, statistics, failures, simulated/local exclusions, duplicates/provenance/network/privacy-field validation and fixture/count consistency. **No tests, lint, type checks, browser or build were executed**, per Command's current canonical resource reservation. Validation is pending, and this preparation does not close Task 15.

Remaining concrete implementation/evidence split: an actual runner must collect first-frame/network/watch/seek/rendition/caption/audio/token outcomes and supporting provenance on existing authorized private-provider resources. This processor handles validation/reporting only. Real whole-event capture composition and remote original restore identity/re-ingest still need the already inventoried runtime/access; they are not solved by this code. Cloudflare remains selected, with no new provider or purchase gate.

## Focused verification after slot release

Command released the heavy slot and authorized one focused serial synthetic suite plus exact-file lint. All six cases passed, with zero failures; exact-file ESLint passed for the library, CLI and test. The tested source is `8fb25ddc21f336ec55e71b5a2642dfe8720015dd`; file hashes, Node version, commands and log hashes are recorded in `evidence/MEDIA-REGIONAL-EVIDENCE-PROCESSOR-20261008/TESTED-SOURCE.json`. No source change followed that successful run. This supersedes only the earlier pending focused-validation status; no actual regional result, broad build/browser/provider call or acceptance flag changed.
