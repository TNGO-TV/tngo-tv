-- Page fixture (disposable local D1 only): a signed-in Social viewer, the accounts
-- they follow, two Flares with a comment thread, notifications and one conversation, sized to
-- the approved Social frames' record slots.
INSERT INTO social_profiles(id,account_user_id,type,name,bio,privacy,onboarded,created_at,updated_at) VALUES
 ('fixture_me','clerk:user_fixturesocial','viewer','Range Day','Weekend shooter and reloader.','public',1,'2026-11-01T08:00:00Z','2026-11-01T08:00:00Z'),
 ('fixture_peer','fixture_peer_account','creator','Alpine Arms','Precision rifle builds and range notes.','public',1,'2026-11-01T08:00:00Z','2026-11-01T08:00:00Z'),
 ('fixture_p2','fixture_p2_account','viewer','Clay Club','Sporting clays every Sunday.','public',1,'2026-11-01T08:00:00Z','2026-11-01T08:00:00Z'),
 ('fixture_p3','fixture_p3_account','brand','Kudu Optics','Optics for long range.','public',1,'2026-11-01T08:00:00Z','2026-11-01T08:00:00Z'),
 ('fixture_p4','fixture_p4_account','instructor','Coach Naidoo','Defensive pistol coaching.','public',1,'2026-11-01T08:00:00Z','2026-11-01T08:00:00Z'),
 ('fixture_p5','fixture_p5_account','viewer','Karoo Hunter','Ethical hunting.','public',1,'2026-11-01T08:00:00Z','2026-11-01T08:00:00Z');
INSERT INTO social_follows(follower_id,following_id,created_at) VALUES('fixture_me','fixture_peer','2026-11-02T08:00:00Z'),('fixture_peer','fixture_me','2026-11-02T08:00:00Z');
INSERT INTO social_flares(id,profile_id,caption,status,visibility,created_at,updated_at) VALUES
 ('fixture_flare_1','fixture_peer','First group at 300 m with the new barrel.','published','public','2026-11-08T06:00:00Z','2026-11-08T06:00:00Z'),
 ('fixture_flare_2','fixture_peer','Cleaning kit for the long weekend.','published','public','2026-11-08T05:00:00Z','2026-11-08T05:00:00Z');
INSERT INTO social_comments(id,profile_id,flare_id,parent_id,body,created_at,updated_at) VALUES
 ('fixture_comment_1','fixture_me','fixture_flare_1',NULL,'Tight group. Which load?','2026-11-08T07:00:00Z','2026-11-08T07:00:00Z'),
 ('fixture_comment_2','fixture_peer','fixture_flare_1','fixture_comment_1','140 gr at 2,700 fps.','2026-11-08T07:30:00Z','2026-11-08T07:30:00Z');
INSERT INTO social_notifications(id,profile_id,actor_id,kind,target_id,read_at,created_at) VALUES
 ('fixture_n1','fixture_me','fixture_peer','follow','fixture_me',NULL,'2026-11-08T08:00:00Z'),
 ('fixture_n2','fixture_me','fixture_peer','reply','fixture_flare_1',NULL,'2026-11-08T07:30:00Z'),
 ('fixture_n3','fixture_me','fixture_p2','follow','fixture_me','2026-11-08T07:00:00Z','2026-11-07T07:00:00Z'),
 ('fixture_n4','fixture_me','fixture_p3','follow','fixture_me','2026-11-08T07:00:00Z','2026-11-06T07:00:00Z');
INSERT INTO social_conversations(id,first_profile_id,second_profile_id,created_at) VALUES('fixture_conversation','fixture_me','fixture_peer','2026-11-08T09:00:00Z');
INSERT INTO social_messages(id,conversation_id,sender_id,body,created_at) VALUES
 ('fixture_m1','fixture_conversation','fixture_peer','Range on Saturday?','2026-11-08T09:00:00Z'),
 ('fixture_m2','fixture_conversation','fixture_me','Yes, 08:00 at the club.','2026-11-08T09:05:00Z'),
 ('fixture_m3','fixture_conversation','fixture_peer','Bring the spotting scope.','2026-11-08T09:10:00Z'),
 ('fixture_m4','fixture_conversation','fixture_me','Will do.','2026-11-08T09:12:00Z');
