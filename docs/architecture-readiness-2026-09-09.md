# TNGO architecture and functionality readiness

Requested by the owner for the website walkthrough. This is an implementation inventory, not a launch certificate. Placeholder permission applies to the review experience; it does not authorize fabricated published courses or false success states.

## Review entry point

`/academy/course-preview` is available only when the server has an enabled Clerk development configuration. It does not require a registered learner or access production records. Production/live-key configuration returns not-found. The page is excluded from indexing and labelled as a structure preview.

The four owner-supplied class entries can be selected. Covers, trailers and each lesson video have distinct file slots. Selected files use temporary browser object URLs; there is no upload request, saved enrollment, fake payment or simulated publication. Changing classes preserves their local selections until refresh/navigation clears them. Replaced files and unmounted previews release their object URLs. Firearms 101 uses the supplied topics; other lesson titles are explicit placeholders.

Course Studio has an Uploads section describing each destination, links to course details and lesson organisation, and a development-only link to the preview. It does not expose pretend working upload buttons for unimplemented course-media integrations.

## Current readiness

| Area | Implemented | Still required before launch acceptance |
| --- | --- | --- |
| Identity | Dedicated TNGO Clerk development configuration; verified identity at Worker boundary | Owner signup and binding, real session acceptance, production Clerk/domain setup |
| Privileges | Owner, scoped channel roles, instructor scope, revocation checks and account workspace links | Signed-in testing with representative real accounts |
| Course structure | Course details, ordered modules/lessons, article lessons, next-lesson navigation | Walkthrough usability acceptance with actual course data |
| Course resources | Essentials and optional tools saved in Course Studio, reviewed and shown on pages | Populate actual instructor-supplied content |
| Review and publication | Draft/review/owner-release workflow, permission and version checks | Verify end-to-end with the finished media integration |
| Course covers | Separate, labelled local preview slot | Dedicated approved artwork upload/assignment |
| Course trailers | Schema field and local preview slot | Scoped upload/assignment, review integrity, private preview and approved public playback |
| Lesson video | Private lesson metadata and local preview slots | Dedicated protected upload, ready-state binding, signed enrolled playback and video progress |
| General media | Existing owner/channel upload and processing recovery | Verify provider settings, interrupted transfer and processing with real files; do not substitute public channel uploads for private course lessons |
| Payments | Existing test-only Academy checkout foundations | Creator fee design/integration, refund terms and verified payment-gated application flow; no live charging |
| Moderation | Human publication control and account privileges | Automated screening provider, quarantined results, flags/timestamps, review decisions, reporting and replacement-media checks |
| Abuse controls | Authentication, scoped access and same-origin mutation checks | Registration/upload/payment rate limits and bot mitigation; abuse workflow acceptance |
| Account reset | Owner-only read-only inventory and cutover procedure | Replacement owner, final inventory, old grants/devices/playback/history reset and verification |
| Delivery operations | Existing cloud media plan and recovery health workflow | Actual encode, startup, seeking, rebuffering and load measurements in South Africa and internationally |

## Architecture acceptance rules

- One course record owns its outline, resources and media assignments. Do not store one-off course layouts or make viewers navigate an unrelated media library to find lessons.
- Every upload has an explicit purpose and course/lesson destination. The backend must validate ownership and permissions even when the interface already restricts choices.
- Uploading, processing, moderation, review and publication are separate states. Failure or uncertainty keeps content private.
- A payment, preview, successful upload or completed encode does not itself authorize publication.
- Course resource changes remain frozen outside draft. Media replacements must be included in review integrity before trailer/lesson video release is accepted.
- Placeholder interactions must remain visibly distinct from saved course data. No sample enrollment, published title, instructor biography or rights claim may be fabricated.
- Existing D1/R2/Site identity remains unchanged. The developer preview is not the public release.

The architecture has substantial working foundations, but the unfinished integrations above mean the platform is not yet functionally complete. The placeholder experience is intended to resolve navigation and labelling before those integrations are accepted.
