CREATE TABLE academy_lesson_views (
 id TEXT PRIMARY KEY, lesson_id TEXT NOT NULL, course_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('intro','free_lesson','enrolled')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(lesson_id,course_id) REFERENCES lessons(id,course_id)
);
CREATE INDEX academy_lesson_views_period ON academy_lesson_views(course_id,created_at,kind);
