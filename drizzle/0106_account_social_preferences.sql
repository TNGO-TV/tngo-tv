ALTER TABLE account_preferences ADD COLUMN comments TEXT NOT NULL DEFAULT 'everyone' CHECK(comments IN ('everyone','followers'));
DROP TRIGGER account_profile_preferences;
CREATE TRIGGER account_profile_preferences AFTER INSERT ON social_profiles
WHEN EXISTS(SELECT 1 FROM account_preferences WHERE account_user_id=NEW.account_user_id)
BEGIN
 UPDATE social_profiles SET
 privacy=(SELECT privacy FROM account_preferences WHERE account_user_id=NEW.account_user_id),
 settings_json=json_set(settings_json,
 '$.comments',(SELECT comments FROM account_preferences WHERE account_user_id=NEW.account_user_id),
 '$.notifications.follow',json(CASE WHEN coalesce((SELECT json_extract(notifications_json,'$.follow') FROM account_preferences WHERE account_user_id=NEW.account_user_id),1)=1 THEN 'true' ELSE 'false' END),
 '$.notifications.reply',json(CASE WHEN coalesce((SELECT json_extract(notifications_json,'$.reply') FROM account_preferences WHERE account_user_id=NEW.account_user_id),1)=1 THEN 'true' ELSE 'false' END),
 '$.notifications.comment',json(CASE WHEN coalesce((SELECT json_extract(notifications_json,'$.comment') FROM account_preferences WHERE account_user_id=NEW.account_user_id),1)=1 THEN 'true' ELSE 'false' END),
 '$.notifications.hit',json(CASE WHEN coalesce((SELECT json_extract(notifications_json,'$.hit') FROM account_preferences WHERE account_user_id=NEW.account_user_id),1)=1 THEN 'true' ELSE 'false' END),
 '$.notifications.flip',json(CASE WHEN coalesce((SELECT json_extract(notifications_json,'$.flip') FROM account_preferences WHERE account_user_id=NEW.account_user_id),1)=1 THEN 'true' ELSE 'false' END))
 WHERE id=NEW.id;
END;
