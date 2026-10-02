# Standard short-form brand video checkpoint

Continues verification v100. Owner asked to build the platform in earnest, with a vertical video experience on brand pages, and explicitly postponed public naming. UI uses neutral "Short-form video"; no Snaps/Shorts brand is established.

Implemented: optional standard brand rail with three selected portrait videos; a fourth replaces the oldest selection while retaining that approved video in the public library. Featured and instructional selections remain independent, three each. Format grouping keeps short/standard exports apart. Each short-form video uses its existing permanent film URL. The portrait viewer has one player, previous/next links, touch swipe and keyboard navigation; navigation reloads the approved film page, preserving publication checks and browser history. It is a brand-specific viewer, not a cross-brand recommendation feed.

Studio supports short-form upload guidance and local preflight, private processing and explicit format selection after provider verification. Original dimensions and media labels are preserved. The setup guide specifies 9:16, recommended1080x1920, up to3minutes, selection and publication steps. Public sections remain hidden without approved selections. Existing approved artwork is contained, never fabricated or silently cropped into a video frame.

Migration0042 adds the video_format column and provider-confirmed metadata keyed to the current asset/provider identity. Authenticated Stream status processing records valid dimensions/duration; browser claims cannot grant short-form eligibility. Exact9:16 and positive duration<=180000ms are checked at classification and public projection. Duration rounds upward to avoid accepting an over-limit video. Public projection still requires the existing rights, brand, editorial and playback checks. Trusted short-form duration replaces declared duration on the permanent page.

Evidence is in evidence/SHORT-FORM: actual component browser fixtures at390/1440, four guide widths, native playback recovery regression, upload preflight, actual SQLite service tests and local MiniflareD1 migration/state/classification tests. Fixtures do not import or publish real brand footage and do not call production video APIs. No real brand short-form release is claimed by the feature deployment.

Existing recordings need current provider metadata before short-form selection; direct-upload processing refresh retrieves it. Publication is still an explicit independent owner action. No identity provider, paid billing, mass public uploads or social interactions are activated.

Next bounded task: accept an owner-approved real portrait upload through processing/review/publication and playback, then build cross-brand short-form discovery. Continue the Odoo hosting/app inventory and dedicated membership/verification bridge separately. No name decision is needed for those technical steps.

Playback compatibility correction: new uploads/copies/recordings and the existing secure-on-reconcile path now use the canonical tngo.tv, legacy tngotv.com and exact native Site hostname, always with signed URLs. Ready direct uploads without trusted metadata no longer skip reconciliation. No provider account configuration or existing remote asset was mutated by development tools; corrections occur through the application's authorised upload/reconcile flow.

Provider schema was checked against https://developers.cloudflare.com/api/resources/stream/methods/get/ (input.width, input.height, duration). Local browser tests use explicit fixtures; no production end-to-end upload or paid provider operation was performed.

Final validation: full Site identity/type-check/lint/build and all83test files passed, with zero lint errors and66warnings. Mobile/desktop public, Studio and upload checks passed; guide passed four widths; all12existing native-player recovery cases passed. Publication receipt is evidence/SHORT-FORM/deployment.json.

Published successfully as v101 from a33c082af89b9063a78ec1b05e4052e4503f4952. Existing Site and bindings preserved; no real brand short-form video was selected or published by this task.
