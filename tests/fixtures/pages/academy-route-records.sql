-- Disposable checker records for a course, an eligible preview, a purchase and an issued certificate.
INSERT INTO courses (id, organization_id, channel_id, instructor_user_id, slug, title, price_minor, status)
VALUES ('fixture_route_course', 'org_tngo', 'skills-and-training', 'clerk:user_fixtureinstructor', 'field-notes', 'Field notes', 1500, 'published'),
       ('fixture_completed_course', 'org_tngo', 'skills-and-training', 'clerk:user_fixtureinstructor', 'keeping-a-journal', 'Keeping a journal', 0, 'published');
INSERT INTO course_sections (id, course_id, title, sequence)
VALUES ('fixture_route_section', 'fixture_route_course', 'Getting started', 0);
INSERT INTO lessons (id, course_id, section_id, title, kind, body, is_free, sequence, status)
VALUES ('fixture_route_preview', 'fixture_route_course', 'fixture_route_section', 'Journal entries', 'quiz', 'Date each journal entry.', 1, 1, 'published');
INSERT INTO quizzes (id, lesson_id) VALUES ('fixture_route_quiz', 'fixture_route_preview');
INSERT INTO quiz_questions (id, quiz_id, prompt, kind, sequence)
VALUES ('fixture_route_question', 'fixture_route_quiz', 'Which detail places an entry in time?', 'single', 0);
INSERT INTO quiz_answers (id, question_id, label, is_correct, sequence)
VALUES ('fixture_route_date', 'fixture_route_question', 'Date', 1, 0),
       ('fixture_route_heading', 'fixture_route_question', 'Heading', 0, 1);
INSERT INTO enrolments (id, course_id, account_user_id, status, source, completed_at)
VALUES ('fixture_completed_enrolment', 'fixture_completed_course', 'clerk:user_fixturelearner', 'completed', 'free', '2026-11-01T12:00:00Z');
INSERT INTO certificates (id, enrolment_id, issued_at)
VALUES ('fixture_route_certificate', 'fixture_completed_enrolment', '2026-11-01T12:00:00Z');
