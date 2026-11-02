-- Private authoring sessions only. This migration grants no publication or enrolment.
CREATE UNIQUE INDEX courses_h5p_organization_identity ON courses(id, organization_id);
CREATE TABLE academy_h5p_drafts (
  id TEXT PRIMARY KEY CHECK(id GLOB 'draft_*'),
  organization_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  lesson_id TEXT NOT NULL,
  created_by TEXT NOT NULL,
  main_library TEXT NOT NULL CHECK(main_library IN ('H5P.CoursePresentation','H5P.QuestionSet','H5P.InteractiveVideo')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(course_id, organization_id) REFERENCES courses(id, organization_id),
  FOREIGN KEY(lesson_id, course_id) REFERENCES lessons(id, course_id)
);
CREATE INDEX academy_h5p_drafts_lesson ON academy_h5p_drafts(organization_id, course_id, lesson_id, created_by);
