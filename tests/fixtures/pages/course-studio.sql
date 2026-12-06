-- Page fixture (disposable local D1 only): an instructor channel member with one
-- draft course whose outline has the approved Course Studio frames' shape.
INSERT INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status) VALUES('instructor_channel','org_tngo','instructor-acceptance','Instructor','instructor','verified','active');
INSERT INTO channel_studio_workspaces(channel_id,organization_id,status,terms_version,created_by,updated_by) VALUES('instructor_channel','org_tngo','active','channel_media_terms_v1','owner@tngo.test','owner@tngo.test');
INSERT INTO channel_invitations(id,organization_id,channel_id,invited_email,role,token_sha256,status,expires_at,invited_by,accepted_by,accepted_at) VALUES('instructor_invite','org_tngo','instructor_channel','instructor@tngo.test','brand_editor','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','accepted','2099-01-01','owner@tngo.test','instructor@tngo.test',CURRENT_TIMESTAMP);
INSERT INTO channel_memberships(id,organization_id,channel_id,user_email,account_user_id,role,status,invitation_id,invited_by,invited_at,activated_by,activated_at) VALUES('instructor_member','org_tngo','instructor_channel','instructor@tngo.test','clerk:user_fixtureinstructor','brand_editor','active','instructor_invite','owner@tngo.test',CURRENT_TIMESTAMP,'owner@tngo.test',CURRENT_TIMESTAMP);
INSERT INTO courses(id,organization_id,channel_id,instructor_user_id,instructor_name,slug,title,status) VALUES('fixture_studio_course','org_tngo','firearms-101','clerk:user_fixtureinstructor','Instructor','long-range-basics','Long Range Basics','draft');
INSERT INTO course_sections(id,course_id,title,sequence) VALUES('fixture_studio_s1','fixture_studio_course','Getting started',0),('fixture_studio_s2','fixture_studio_course','On the range',1);
INSERT INTO lessons(id,course_id,section_id,title,kind,sequence,duration_seconds,status,h5p_enabled,mux_playback_id) VALUES
 ('fixture_studio_video','fixture_studio_course','fixture_studio_s1','Reading the wind','video',1,420,'draft',1,'fixture_playback'),
 ('fixture_studio_zero','fixture_studio_course','fixture_studio_s1','Zeroing at 100 m','video',2,360,'draft',1,NULL),
 ('fixture_studio_card','fixture_studio_course','fixture_studio_s1','Range card','document',3,0,'draft',0,NULL),
 ('fixture_studio_slides','fixture_studio_course','fixture_studio_s1','Ballistics overview','slides',4,0,'draft',1,NULL),
 ('fixture_studio_quiz','fixture_studio_course','fixture_studio_s1','Wind check','quiz',5,0,'draft',1,NULL),
 ('fixture_studio_drill','fixture_studio_course','fixture_studio_s2','Positional drill','video',6,300,'draft',1,NULL),
 ('fixture_studio_log','fixture_studio_course','fixture_studio_s2','Data book','document',7,0,'draft',0,NULL);
INSERT INTO quizzes(id,lesson_id) VALUES('fixture_studio_quiz_policy','fixture_studio_quiz');
