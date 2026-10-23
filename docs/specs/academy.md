# Academy: built on Odoo eLearning, made our own (owner, 23 Oct)

The Homepage is for marketing; courses are where the revenue comes from. Odoo eLearning (`website_slides`) is the engine behind courses, lessons, quizzes, progress, certificates, reviews, payment and CRM. TNGO is the screen people see, plus the extra tools listed under "What TNGO adds" below.

## Master frames (Figma, page 03 Academy). Build from these; don't redesign them.
- Course sales page, desktop: `132:3930`
- Lesson player, desktop `134:4179`; phone `134:4337`; tab panels `136:4451`
- Course Studio for instructors (interactive video editor, Slide builder, Quiz builder): `138:4347`
- Components on 00 Foundations: Lesson row (4 types × 4 states) `127:267`, Course card `127:268`

## Where the data comes from in Odoo
| Screen element | Odoo source |
|---|---|
| Course, title, summary, description | `slide.channel` name / description_short / description |
| Which of the 5 Academy channels a course belongs to | `slide.channel.tag` (tag group "Channel") |
| Price, Buy button, enrolment | `slide.channel` enroll = payment, product_id; checkout through Odoo eCommerce + Stripe |
| Sections and lessons | `slide.slide` (is_category = section; slide_category video / document / quiz / infographic / article) |
| Free preview lessons | `slide.slide.is_preview` |
| Downloads | `slide.slide.resource` |
| Quizzes | `slide.question` / `slide.answer`, with points |
| Progress and completed lessons | `slide.channel.partner`, `slide.slide.partner` |
| Certificate | Odoo certification (survey) |
| Reviews and rating | `rating.rating` on `slide.channel` |
| Q&A | `website_forum` linked to the course |
| Requirements | `prerequisite_channel_ids` |
| Instructor sign-up | CRM lead (`crm.lead`) |

## What TNGO adds on top (stored in TNGO D1 + Mux, linked by Odoo IDs)
**Player:** speed control, 0.25× slow motion, frame-by-frame step, A–B loop, captions, quality, picture-in-picture, fullscreen, chapters, and markers on the timeline.

**Learner tools:**
- Notes saved at a timestamp
- Bookmarks
- Ask the instructor at a timestamp (posts to the Odoo forum)
- Searchable transcript (from Mux captions)
- Save offline in the app

**Interactive video:**
- Hotspots: click inside the video to open a detail card, jump to a time, or open a product or lesson.
- Picture-in-picture second video, so an instructor close-up shows inside a wide shot.
- Checkpoint questions that pause the video.
- Pause points.
- Product links.

**Course Studio for instructors:**
- Outline editor with drag-to-reorder.
- Add-lesson menu: video, interactive video, slides, quiz, document, file, live session.
- Timeline editor with tracks for Video, PiP, Slides, Hotspots, Questions and Chapters.
- Slide builder: import PDF or PPTX, layouts, voice-over.
- Quiz builder: single choice, multiple choice, true/false, tap on image, put steps in order, video checkpoint; pass mark and number of attempts.

## Rule
Odoo is the system of record. Never duplicate course, lesson, price or enrolment data in TNGO. TNGO stores only its own additions (notes, hotspots, PiP, checkpoints, transcripts), each keyed to the Odoo `slide.slide` id.

## Free access (owner, 23 Oct)
- **Every course has an intro video.** It is required, free to everyone, and no longer than 2:00. Studio rejects a longer upload. It plays in the Buy card ("Watch intro · free") and is the first row of the outline.
  - Odoo: a preview lesson (`slide.slide`, is_preview = true) at sequence 0, tagged "intro".
- **First lesson free** is an instructor switch in Studio. When it is on, the course page shows a "Watch lesson 1 free" button and a Free label on lesson 1.
  - Odoo: is_preview on the first lesson.
- The instructor can also mark any other lesson free, and can require sign-in for free lessons. A sign-in creates an Odoo CRM lead.

## Instructor controls (Course Studio, 138:4347)
These sit in addition to the controls already listed under "Course Studio" above:
- Intro video upload, with the 2:00 limit
- First lesson free switch
- Mark any lesson free
- Sign-in needed for free lessons

## Checkout rule
The Figma checkout (183:12799) shows card fields only to mark where payment goes. In code, that area is
**Stripe's embedded Payment Element**, which is test mode only until the owner says otherwise. Card details never
touch TNGO servers or Odoo. Odoo creates the sale.order, and Stripe confirms the payment.transaction.
