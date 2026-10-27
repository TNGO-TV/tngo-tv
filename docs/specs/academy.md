# Academy — TNGO D1

**TNGO D1 is the system of record; Odoo removed.** Every existing Academy master frame stays the same; this change replaces the data source.

## Approved frames

- Sales page `132:3930`; learner desktop `134:4179`, phone `134:4337`, tab panels `136:4451`.
- Course Studio `138:4347`, `157:*`; Foundations lesson row `127:267`, course card `127:268`.
- Checkout `183:12799`; Stripe Payment Element, never card fields on TNGO servers.

## Data and access

D1 owns `courses`, five `course_channels`, `course_sections`, `lessons`, `lesson_resources`, `quizzes`, `quiz_questions`, `quiz_answers`, `enrolments`, `lesson_progress`, `quiz_attempts`, `certificates`, `course_reviews` and `course_leads`.

The five channels are Firearms 101, Skills and Training, Gunsmith, Sport Shooting, Advanced Skills. Courses belong to a channel; lessons belong to a course and optionally a section. All public reads require publication. Every learner read/write uses the stable signed-in account ID, current enrolment and lesson/course relationship. Instructor writes use existing instructor membership and course ownership. Owners may administer TNGO courses.

Private notes, bookmarks, resume positions, chapters and interactions use D1 lesson IDs. Legacy Odoo additions remain archived until an explicit `legacy_odoo_id` mapping rekeys them; native notes/resume are rekeyed only when the lesson ID is preserved. No guessed ID or entitlement import is permitted.

## Free access

Every course requires a free intro video no longer than 120 seconds. Studio validates authoritative Mux duration, and D1 rejects a longer intro. Intro remains sequence zero and publicly accessible. Instructors can make the first lesson or any other lesson free and require sign-in for free lessons. Such sign-ins create D1 leads. Protected media is authorized on each request; signed Mux playback is issued only after access checks.

## Studio

Outline drag/keyboard reorder, sections, video, slides rendered from PDF, document, download and quiz lessons. Files stay private in R2; video stays on Mux. Quiz types: single choice, multiple choice, true/false and steps in order. Pass mark and maximum attempts are enforced server-side. Answer keys are never included in learner definitions. Quizzes with recorded attempts require a new lesson rather than rewriting historical grades.

Publish requires the intro, ready lesson assets and complete quizzes. Unpublish immediately removes public access. Missing content is not replaced with seeded courses, claims or fabricated media.

## Buying and completion

Launch prices are USD. Stripe remains TEST only. Checkout Sessions use `ui_mode=elements` and explicitly disable Adaptive Pricing at launch. D1 stores an immutable checkout quote bound to account, course, amount and session. The existing signature-verified `stripe-academy` webhook re-reads Stripe evidence and creates the enrolment. A browser redirect never grants access. Free courses enrol on click. Progress is monotonic; quiz completion requires passing the quiz. Completing every published lesson issues a private downloadable certificate PDF. Reviews require completed enrolment.

## Leads and retained Odoo features

Free-lesson sign-ins, instructor applications/onboarding and enquiries go to D1, with an SES notice to the owner and an owner-only `/studio/leads` list. Failed email does not discard a lead. No new custom field, action, module or model is created in Odoo.

Shop, instructor bookings and creator settlements retain their existing Odoo code behind `ODOO_ENABLED=false` by default. See [Odoo removal](../odoo-removal.md) for the source inventory, owner-executed removal steps and subscription follow-up.
