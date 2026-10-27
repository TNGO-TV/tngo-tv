-- A saved private account preference must survive creating the Social profile later.
CREATE TRIGGER account_profile_preferences AFTER INSERT ON social_profiles
WHEN EXISTS(SELECT 1 FROM account_preferences WHERE account_user_id=NEW.account_user_id)
BEGIN
 UPDATE social_profiles SET
 privacy=(SELECT privacy FROM account_preferences WHERE account_user_id=NEW.account_user_id),
 settings_json=json_set(settings_json,
 '$.notifications.follow',json(CASE WHEN (SELECT json_extract(notifications_json,'$.follow') FROM account_preferences WHERE account_user_id=NEW.account_user_id)=1 THEN 'true' ELSE 'false' END),
 '$.notifications.reply',json(CASE WHEN (SELECT json_extract(notifications_json,'$.reply') FROM account_preferences WHERE account_user_id=NEW.account_user_id)=1 THEN 'true' ELSE 'false' END))
 WHERE id=NEW.id;
END;
