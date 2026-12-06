-- Page fixture (disposable local D1 only): one published course whose outline has
-- the approved frame's shape, and an enrolment for the checker's signed-in learner.
INSERT INTO courses(id,organization_id,channel_id,instructor_user_id,instructor_name,slug,title,summary,description,status)
 VALUES('fixture_course','org_tngo','firearms-101','clerk:user_fixtureinstructor','Instructor','precision-rifle-fundamentals','Precision Rifle Fundamentals','Fundamentals of precision rifle shooting.','Fundamentals of precision rifle shooting.','published');
INSERT INTO course_sections(id,course_id,title,sequence) VALUES('fixture_s1','fixture_course','Getting started',0),('fixture_s2','fixture_course','On the range',1);
INSERT INTO lessons(id,course_id,section_id,title,description,kind,sequence,duration_seconds,status,h5p_enabled) VALUES
 ('fixture_video','fixture_course','fixture_s1','Safe handling','Handling a rifle safely at every stage.','video',1,420,'published',0),
 ('fixture_notes','fixture_course','fixture_s1','Range rules','The rules every range follows.','document',2,0,'published',0),
 ('fixture_slides','fixture_course','fixture_s1','Parts of the rifle','The main parts and what each one does.','slides',3,0,'published',1),
 ('fixture_checklist','fixture_course','fixture_s1','Pre-range checklist','What to check before you leave.','document',4,0,'published',0),
 ('fixture_quiz','fixture_course','fixture_s1','Safety check','Questions on safe handling.','quiz',5,0,'published',1),
 ('fixture_position','fixture_course','fixture_s2','Prone position','Building a stable prone position.','video',6,360,'published',0),
 ('fixture_trigger','fixture_course','fixture_s2','Trigger control','Pressing the trigger without disturbing the sight picture.','video',7,300,'published',0);
INSERT INTO quizzes(id,lesson_id,pass_mark,max_attempts) VALUES('fixture_quiz_policy','fixture_quiz',80,3);
INSERT INTO enrolments(id,course_id,account_user_id,source) VALUES('fixture_enrolment','fixture_course','clerk:user_fixturelearner','free');
INSERT INTO lesson_progress(enrolment_id,lesson_id,course_id,percent,completed_at) VALUES('fixture_enrolment','fixture_video','fixture_course',100,CURRENT_TIMESTAMP),('fixture_enrolment','fixture_notes','fixture_course',100,CURRENT_TIMESTAMP);
