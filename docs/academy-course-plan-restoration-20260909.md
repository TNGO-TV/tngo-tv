# Academy course-plan restoration — 9 September 2026

Owner correction: Academy must show the course titles supplied earlier, with Firearms 101 topics under that channel. Previous implementation retained these only in the development preview and exposed an empty published catalogue publicly. That was an implementation omission, not missing owner direction.

Restored owner-supplied announcements:
- Reloading – Beginner
- Get PRS Ready
- Be Prepared: Protecting Your Castle
- Firearms 101: Safe Storage, Responsible Ownership, Critical Gun Care

The public Academy now has searchable course-plan cards; Firearms 101 also has individual topic links. Each course opens a durable /academy/upcoming/[slug] page with Course Outline, Essentials and Recommended Tools. Topics link to their outline anchors. Entries are labelled In preparation. No instructor, price, lesson duration, playable video, rights approval or enrollment is fabricated. Existing published catalogue queries and publication/checkout gates remain unchanged. Unknown slugs return not-found.

Development source e389bba; native source 8cc28c46d778c007ce534695c156ac4c60acf29e. Required verifier passed 227 tests plus typecheck/lint/build. Phone-sized Chromium local acceptance verified four titles, three Firearms topics, PRS search-to-detail, Essentials navigation and absence of a fake playable video. Initial browser filtering check clicked before React's state update; repeated with hydration and filtered-result wait passed. This is not media-upload or production learning acceptance.

Lesson: separate visible owner-approved course announcements from released learning. Publication safety must not hide an explicitly requested upcoming catalogue. Do not conflate supplied titles/trailer plans with received video files.


Release: Version 60, environment 14, deployment appgdep_6aa1a6439ef08191bb15c3d49a6c8b35 succeeded. Public Chromium phone-sized acceptance passed the same four-title/three-topic/search/detail checks on https://tngotv.com. The first public test filled search before client hydration and timed out; waiting for Clerk/client readiness then interacting passed. No backend course publication or media upload was performed.
