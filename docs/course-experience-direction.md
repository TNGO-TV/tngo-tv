# Course experience and platform direction

Owner direction, 9 September 2026: a premium, immersive and independent home for lawful firearms businesses, instructors and creators. TNGO champions the US Second Amendment and advocates responsible, lawful ownership internationally. This is the platform's editorial position, not a claim that one country's constitutional protections apply globally.

The learner template now places one selected lesson first, followed by the next lesson and a Continue action. It resumes the existing first unfinished lesson and retains the established course ordering and progress checks. Selecting Continue changes lessons; it does not falsely mark the preceding lesson complete. Below it, the Course Outline, Essentials and Recommended Tools menu keeps supporting information out of the main lesson area. Essentials reads existing course prerequisites and audience information.

The layout uses the existing dark TNGO palette, restrained red actions and larger reading space. The public homepage states the independent purpose, and the Academy footer reflects responsible ownership and lawful rights.

## Remaining work

- Essentials and Recommended Tools now have dedicated plain-text fields in Course Studio (3,000 characters each). Their approved values populate public course details and learner sections. No equipment is generated or recommended automatically.
- Essentials holds required materials/preparation separately from prerequisites. Recommended Tools holds optional equipment; both preserve line breaks without accepting embedded HTML.
- Trailer and lesson upload assignment, private review preview and approved playback are now implemented; see `docs/academy-media-architecture.md`. Live provider/browser acceptance remains pending.
- The learner player now requests access-checked signed playback. It shows a recoverable error when media is unavailable and never bypasses enrollment or review gates.
- The proposed one-time USD 10 creator fee, bot protection, automated moderation and review queue are not implemented or activated by this visual change. Stripe remains test-only.
- Human editorial approval remains required for publication. The intended moderation sequence is private upload, processing/screening, course-fit checks, owner decision and approved publication; replacing approved content requires fresh review.
- Policies should refer to relevant law enforcement authorities internationally. Payment references can assist an investigation; payment is not proof of identity, and records must be handled responsibly.

The owner has supplied four class entries. File locations remain pending. Do not generate substitute trailers, invent instructors, or publish placeholder classes as if actual course media had been supplied.

## Resource-field implementation

Migration `0027_course_resources.sql` adds two empty-by-default fields and freezes resource changes outside draft. Existing role checks and optimistic version checks govern edits. Resource text enters the review snapshot when nonempty; empty new fields are omitted from the snapshot to preserve historical hash shape. Older clients that omit the fields preserve their stored values. Live schema and publication have not been changed.
