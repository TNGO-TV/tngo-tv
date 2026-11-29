-- Figma checker fixture (disposable local D1 only): an instructor channel member with one
-- draft course whose outline has the approved Course Studio frames' shape.
INSERT INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status) VALUES('instructor_channel','org_tngo','instructor-acceptance','Instructor','instructor','verified','active');
INSERT INTO channel_studio_workspaces(channel_id,organization_id,status,terms_version,created_by,updated_by) VALUES('instructor_channel','org_tngo','active','channel_media_terms_v1','owner@tngo.test','owner@tngo.test');
INSERT INTO channel_invitations(id,organization_id,channel_id,invited_email,role,token_sha256,status,expires_at,invited_by,accepted_by,accepted_at) VALUES('instructor_invite','org_tngo','instructor_channel','instructor@tngo.test','brand_editor','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','accepted','2099-01-01','owner@tngo.test','instructor@tngo.test',CURRENT_TIMESTAMP);
INSERT INTO channel_memberships(id,organization_id,channel_id,user_email,account_user_id,role,status,invitation_id,invited_by,invited_at,activated_by,activated_at) VALUES('instructor_member','org_tngo','instructor_channel','instructor@tngo.test','clerk:user_figmainstructor','brand_editor','active','instructor_invite','owner@tngo.test',CURRENT_TIMESTAMP,'owner@tngo.test',CURRENT_TIMESTAMP);
INSERT INTO courses(id,organization_id,channel_id,instructor_user_id,instructor_name,slug,title,status) VALUES('figma_studio_course','org_tngo','firearms-101','clerk:user_figmainstructor','Instructor','long-range-basics','Long Range Basics','draft');
INSERT INTO course_sections(id,course_id,title,sequence) VALUES('figma_studio_s1','figma_studio_course','Getting started',0),('figma_studio_s2','figma_studio_course','On the range',1);
INSERT INTO lessons(id,course_id,section_id,title,kind,sequence,duration_seconds,status,h5p_enabled,mux_playback_id) VALUES
 ('figma_studio_video','figma_studio_course','figma_studio_s1','Reading the wind','video',1,420,'draft',1,'figma_playback'),
 ('figma_studio_zero','figma_studio_course','figma_studio_s1','Zeroing at 100 m','video',2,360,'draft',1,NULL),
 ('figma_studio_card','figma_studio_course','figma_studio_s1','Range card','document',3,0,'draft',0,NULL),
 ('figma_studio_slides','figma_studio_course','figma_studio_s1','Ballistics overview','slides',4,0,'draft',1,NULL),
 ('figma_studio_quiz','figma_studio_course','figma_studio_s1','Wind check','quiz',5,0,'draft',1,NULL),
 ('figma_studio_drill','figma_studio_course','figma_studio_s2','Positional drill','video',6,300,'draft',1,NULL),
 ('figma_studio_log','figma_studio_course','figma_studio_s2','Data book','document',7,0,'draft',0,NULL);
INSERT INTO quizzes(id,lesson_id) VALUES('figma_studio_quiz_policy','figma_studio_quiz');
