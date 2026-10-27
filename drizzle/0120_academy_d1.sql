-- Academy system of record. No Odoo reads, writes or content seeds.
PRAGMA foreign_keys = ON;
CREATE TABLE course_channels (
 id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, sequence INTEGER NOT NULL UNIQUE
);
INSERT INTO course_channels VALUES
 ('firearms-101','Firearms 101',0),('skills-and-training','Skills and Training',1),
 ('gunsmith','Gunsmith',2),('sport-shooting','Sport Shooting',3),('advanced-skills','Advanced Skills',4);
CREATE TABLE courses (
 id TEXT PRIMARY KEY, organization_id TEXT NOT NULL REFERENCES organizations(id),
 channel_id TEXT NOT NULL REFERENCES course_channels(id), instructor_user_id TEXT NOT NULL,
 instructor_name TEXT NOT NULL DEFAULT '', slug TEXT NOT NULL UNIQUE, title TEXT NOT NULL,
 summary TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '',
 level TEXT NOT NULL DEFAULT 'all_levels' CHECK(level IN ('all_levels','beginner','intermediate','advanced')),
 price_minor INTEGER NOT NULL DEFAULT 0 CHECK(typeof(price_minor)='integer' AND price_minor>=0),
 currency TEXT NOT NULL DEFAULT 'USD' CHECK(currency='USD'),
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')),
 first_lesson_free INTEGER NOT NULL DEFAULT 0 CHECK(first_lesson_free IN (0,1)),
 free_requires_signin INTEGER NOT NULL DEFAULT 0 CHECK(free_requires_signin IN (0,1)),
 cover_key TEXT, legacy_odoo_id INTEGER UNIQUE,
 version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX courses_public_channel ON courses(status,channel_id);
CREATE INDEX courses_instructor ON courses(organization_id,instructor_user_id,status);
CREATE TABLE course_sections (
 id TEXT PRIMARY KEY, course_id TEXT NOT NULL REFERENCES courses(id), title TEXT NOT NULL,
 sequence INTEGER NOT NULL CHECK(sequence>=0), UNIQUE(id,course_id)
);
CREATE TABLE lessons (
 id TEXT PRIMARY KEY, course_id TEXT NOT NULL REFERENCES courses(id), section_id TEXT,
 title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
 kind TEXT NOT NULL CHECK(kind IN ('video','slides','document','quiz','download')),
 is_free INTEGER NOT NULL DEFAULT 0 CHECK(is_free IN (0,1)),
 is_intro INTEGER NOT NULL DEFAULT 0 CHECK(is_intro IN (0,1)),
 sequence INTEGER NOT NULL CHECK(sequence>=0), duration_seconds INTEGER NOT NULL DEFAULT 0 CHECK(duration_seconds>=0),
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','ready','published','archived')),
 mux_asset_id TEXT, mux_playback_id TEXT, file_key TEXT, body TEXT NOT NULL DEFAULT '',
 legacy_odoo_id INTEGER UNIQUE, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(section_id,course_id) REFERENCES course_sections(id,course_id),
 CHECK(is_intro=0 OR (kind='video' AND is_free=1 AND sequence=0 AND duration_seconds>0 AND duration_seconds<=120)),
 UNIQUE(id,course_id)
);
CREATE UNIQUE INDEX lessons_one_intro ON lessons(course_id) WHERE is_intro=1;
CREATE INDEX lessons_outline ON lessons(course_id,status,sequence,id);
CREATE TABLE lesson_resources (
 id TEXT PRIMARY KEY, lesson_id TEXT NOT NULL REFERENCES lessons(id), title TEXT NOT NULL,
 file_key TEXT NOT NULL, content_type TEXT NOT NULL, sequence INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE quizzes (
 id TEXT PRIMARY KEY, lesson_id TEXT NOT NULL UNIQUE REFERENCES lessons(id),
 pass_mark INTEGER NOT NULL DEFAULT 70 CHECK(pass_mark BETWEEN 1 AND 100),
 max_attempts INTEGER NOT NULL DEFAULT 3 CHECK(max_attempts BETWEEN 1 AND 100), version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE quiz_questions (
 id TEXT PRIMARY KEY, quiz_id TEXT NOT NULL REFERENCES quizzes(id), prompt TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('single','multiple','boolean','order')),
 sequence INTEGER NOT NULL CHECK(sequence>=0), points INTEGER NOT NULL DEFAULT 1 CHECK(points>0)
);
CREATE TABLE quiz_answers (
 id TEXT PRIMARY KEY, question_id TEXT NOT NULL REFERENCES quiz_questions(id), label TEXT NOT NULL,
 is_correct INTEGER NOT NULL DEFAULT 0 CHECK(is_correct IN (0,1)), sequence INTEGER NOT NULL CHECK(sequence>=0)
);
CREATE TABLE enrolments (
 id TEXT PRIMARY KEY, course_id TEXT NOT NULL REFERENCES courses(id), account_user_id TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','completed','revoked')),
 source TEXT NOT NULL CHECK(source IN ('free','stripe')), stripe_session_id TEXT UNIQUE,
 enrolled_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, completed_at TEXT,
 UNIQUE(course_id,account_user_id), UNIQUE(id,course_id),
 CHECK(source<>'stripe' OR stripe_session_id IS NOT NULL),
 CHECK((status='completed')=(completed_at IS NOT NULL))
);
CREATE INDEX enrolments_learner ON enrolments(account_user_id,status);
CREATE TABLE lesson_progress (
 enrolment_id TEXT NOT NULL, lesson_id TEXT NOT NULL, course_id TEXT NOT NULL,
 percent INTEGER NOT NULL DEFAULT 0 CHECK(percent BETWEEN 0 AND 100),
 completed_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(enrolment_id,lesson_id),
 FOREIGN KEY(enrolment_id,course_id) REFERENCES enrolments(id,course_id),
 FOREIGN KEY(lesson_id,course_id) REFERENCES lessons(id,course_id),
 CHECK((percent=100)=(completed_at IS NOT NULL))
);
CREATE TABLE quiz_attempts (
 id TEXT PRIMARY KEY, quiz_id TEXT NOT NULL REFERENCES quizzes(id), enrolment_id TEXT NOT NULL REFERENCES enrolments(id),
 attempt_number INTEGER NOT NULL CHECK(attempt_number>0), score INTEGER NOT NULL CHECK(score BETWEEN 0 AND 100),
 passed INTEGER NOT NULL CHECK(passed IN (0,1)), answers_json TEXT NOT NULL CHECK(json_valid(answers_json)),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(quiz_id,enrolment_id,attempt_number)
);
CREATE TRIGGER quiz_attempt_scope BEFORE INSERT ON quiz_attempts
WHEN NOT EXISTS(SELECT 1 FROM quizzes q JOIN lessons l ON l.id=q.lesson_id JOIN enrolments e ON e.course_id=l.course_id
 WHERE q.id=NEW.quiz_id AND e.id=NEW.enrolment_id AND e.status IN ('active','completed')
 AND NEW.attempt_number<=q.max_attempts)
BEGIN SELECT RAISE(ABORT,'Invalid quiz enrolment or attempts exhausted'); END;
CREATE TABLE certificates (
 id TEXT PRIMARY KEY, enrolment_id TEXT NOT NULL UNIQUE REFERENCES enrolments(id),
 issued_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TRIGGER certificate_completion BEFORE INSERT ON certificates
WHEN NOT EXISTS(SELECT 1 FROM enrolments WHERE id=NEW.enrolment_id AND status='completed')
BEGIN SELECT RAISE(ABORT,'Course completion required'); END;
CREATE TABLE course_reviews (
 id TEXT PRIMARY KEY, enrolment_id TEXT NOT NULL UNIQUE REFERENCES enrolments(id),
 rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5), body TEXT NOT NULL CHECK(length(body)<=2000),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TRIGGER review_completion BEFORE INSERT ON course_reviews
WHEN NOT EXISTS(SELECT 1 FROM enrolments WHERE id=NEW.enrolment_id AND status='completed')
BEGIN SELECT RAISE(ABORT,'Course completion required'); END;
CREATE TABLE course_leads (
 id TEXT PRIMARY KEY, organization_id TEXT NOT NULL REFERENCES organizations(id), course_id TEXT REFERENCES courses(id),
 account_user_id TEXT, email TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('free_lesson','instructor','enquiry')),
 message TEXT NOT NULL DEFAULT '' CHECK(length(message)<=10000),
 status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','seen','closed')),
 email_status TEXT NOT NULL DEFAULT 'pending' CHECK(email_status IN ('pending','sent','failed')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX course_leads_inbox ON course_leads(organization_id,status,created_at);
CREATE TABLE lesson_annotations (
 id TEXT PRIMARY KEY, account_user_id TEXT NOT NULL, lesson_id TEXT NOT NULL REFERENCES lessons(id),
 kind TEXT NOT NULL CHECK(kind IN ('note','bookmark')), timestamp_ms INTEGER NOT NULL CHECK(timestamp_ms>=0),
 body TEXT NOT NULL DEFAULT '' CHECK(length(body)<=10000), version INTEGER NOT NULL DEFAULT 1,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX lesson_annotations_owner ON lesson_annotations(account_user_id,lesson_id,timestamp_ms);
CREATE TABLE lesson_resume (
 account_user_id TEXT NOT NULL, lesson_id TEXT NOT NULL REFERENCES lessons(id),
 position_ms INTEGER NOT NULL DEFAULT 0 CHECK(position_ms>=0), version INTEGER NOT NULL DEFAULT 1,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(account_user_id,lesson_id)
);
CREATE TABLE lesson_interactions (
 id TEXT PRIMARY KEY, lesson_id TEXT NOT NULL REFERENCES lessons(id),
 kind TEXT NOT NULL CHECK(kind IN ('hotspot','pip','checkpoint','chapter','pause')),
 start_ms INTEGER NOT NULL CHECK(start_ms>=0), end_ms INTEGER NOT NULL CHECK(end_ms>=start_ms),
 payload_json TEXT NOT NULL CHECK(json_valid(payload_json)), version INTEGER NOT NULL DEFAULT 1,
 created_by TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX lesson_interactions_timeline ON lesson_interactions(lesson_id,start_ms);
-- Preserve old private additions in place. Rekey automatically when an explicitly
-- mapped lesson is imported; never infer that an Odoo integer is a D1 lesson id.
CREATE TRIGGER lessons_rekey_odoo_additions AFTER INSERT ON lessons WHEN NEW.legacy_odoo_id IS NOT NULL
BEGIN
 INSERT OR IGNORE INTO lesson_annotations(id,account_user_id,lesson_id,kind,timestamp_ms,body,version,updated_at)
 SELECT id,account_user_id,NEW.id,kind,timestamp_ms,body,version,updated_at FROM academy_odoo_annotations WHERE odoo_slide_id=NEW.legacy_odoo_id;
 INSERT OR IGNORE INTO lesson_interactions(id,lesson_id,kind,start_ms,end_ms,payload_json,version,created_by,updated_at)
 SELECT id,NEW.id,kind,start_ms,end_ms,payload_json,version,created_by,updated_at FROM academy_odoo_interactions WHERE odoo_slide_id=NEW.legacy_odoo_id;
END;
CREATE TRIGGER lessons_rekey_native_additions AFTER INSERT ON lessons
BEGIN
 INSERT OR IGNORE INTO lesson_annotations(id,account_user_id,lesson_id,kind,timestamp_ms,body,version,updated_at)
 SELECT n.id,e.account_user_id,NEW.id,'note',0,n.note_text,n.version,n.updated_at
 FROM academy_lesson_notes n JOIN academy_enrollments e ON e.id=n.enrollment_id WHERE n.lesson_episode_id=NEW.id;
 INSERT OR IGNORE INTO lesson_resume(account_user_id,lesson_id,position_ms,version,updated_at)
 SELECT e.account_user_id,NEW.id,r.position_ms,r.version,r.updated_at FROM academy_lesson_resume r
 JOIN academy_enrollments e ON e.id=r.enrollment_id WHERE r.lesson_episode_id=NEW.id ORDER BY r.updated_at DESC;
END;
