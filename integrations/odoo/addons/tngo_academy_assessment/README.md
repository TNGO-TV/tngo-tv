# Proposed native Academy assessment contract v1

This is source for review, **not an installed/approved extension**. The website never installs it, creates fields remotely or falls back to remote read/modify/write grading. Missing `tngo_academy_assessment` yields an unavailable assessment while other course functions remain usable. The test UUID is pinned in the native method as well as the website transport. No live database is supported by this artifact.

The named Odoo test-copy's hosting/version/module installation capabilities are unverified. Python addons require an Odoo deployment that supports custom modules; if this is Odoo Online, an owner-approved supported native implementation of this transaction contract is still required. Do not claim the supplied addon can be uploaded to SaaS as-is. No module, server action or field was installed in this task.

## Native data and methods

- Existing `slide.question`: `tngo_kind`, `tngo_points`, `tngo_config` (private native image region / referenced image or video slide / checkpoint timestamp).
- Existing `slide.slide`: `tngo_pass_mark`, `tngo_max_attempts` (zero means unlimited), `tngo_assessment_epoch` (internal MVCC fence; not course content).
- Existing `slide.slide.partner`: native `completed` and `quiz_attempts_count`; `tngo_quiz_receipts` stores request digest and result in Odoo, never D1. Idempotency keys are not pruned, because replaying an old key must never count another attempt.
- `slide.slide.tngo_quiz_read`: versioned definition. Learners receive no correct-answer IDs or image regions. Ordering choices are shuffled deterministically rather than exposing their native correct sequence.
- Native answer validation is extended for multiple choice, ordering and image-region questions; the inherited single-choice integrity check otherwise rejects ordering (all steps participate) and tap-image (no answer choices). The same pure definition rules validate these types. Native single/true-false/checkpoint validation remains inherited.
- `slide.slide.tngo_quiz_save`: instructor-owner validation, same transaction lock, revision check, native question/answer writes and policy update. Media must belong to the course; preview assessments can reference only preview media.
- `slide.slide.tngo_quiz_submit`: rechecks membership/publication, serializes the native transaction, applies current policy and weighted grading, updates native progress monotonically, awards the native attempt-tier karma once and records the idempotent result.
- `slide.slide.tngo_quiz_preview`: read-only grade, zero attempts/karma/progress/enrolment writes. The website first enforces native preview/sign-in policy.

Native methods are restricted to a system service account on the pinned copy. The website also authenticates the learner/instructor, checks exact course/slide membership or native course ownership, and derives the native partner from verified account email. The native grading method requires a unique active Odoo user for first-pass karma. Missing native learner identity aborts the entire transaction instead of silently losing points.

## Concurrency and retries

The native transaction locks the slide row, updates an internal epoch and locks the existing native progress row. The epoch update matters under Odoo's PostgreSQL REPEATABLE READ isolation: a waiting transaction with an older snapshot must raise a serialization conflict and be retried by Odoo with a fresh snapshot, rather than read stale progress after a lock-only wait. Native instructor edits lock the same slide and update its normal record version.

Within that transaction: existing request receipt → payload digest check → definition revision → attempt limit → grade → first-pass native karma → native attempt/progress write → receipt. All writes roll back together. Failed retakes never write `completed=False`. The learner sends a UUID key and freezes the submitted payload after an uncertain network outcome; retry uses the same key, revision and answers. A confirmed result permits a new explicit attempt/key only when native policy allows it. Reusing a key with different answers is a conflict. Stale definitions and invalid answers do not consume attempts.

`tests/academy_native_assessment_test.py` executes the actual coordinator against SQLite transactions with forced concurrent starts, held transactions, rollback and duplicate requests. This proves coordinator ordering and invariants, **not Odoo/PostgreSQL runtime acceptance**. The adapter fence/locks also have structural checks. Before enabling the contract, the same races must pass in the actual test-copy module, including Odoo's serialization retry behaviour, concurrent native website submissions, revocation, native karma and computed course progress.

## Scope completed in code / outstanding dependency

The learner and instructor interfaces support single choice, multiple choice, true/false, tap image, ordering and video checkpoint, weighted scores, pass mark, maximum attempts and confirmed-result retry policy. They use this native contract; no local course/assessment mirror is introduced. Source/API/UI implementation does not prove native module acceptance. The interactive video editor and slide builder remain the separately authorized second PR.

Odoo source references used to preserve native semantics: [slide model and native attempt rewards](https://github.com/odoo/odoo/blob/19.0/addons/website_slides/models/slide_slide.py), [native answer constraints](https://github.com/odoo/odoo/blob/19.0/addons/website_slides/models/slide_question.py), [native quiz controller](https://github.com/odoo/odoo/blob/19.0/addons/website_slides/controllers/main.py). No code was copied from these sources into a deployment.
