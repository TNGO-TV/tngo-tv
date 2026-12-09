-- The portrait phone hero (channel_hero_mobile) is optional since PR #403: a brand publishes with
-- its logo and landscape hero, and phones show that hero whole. This trigger still demanded the
-- portrait slot before a brand's first film could get its editorial card, so publishing any film
-- from a brand without one failed. Same rule otherwise: logo and official authorship disclosure.
DROP TRIGGER official_media_editorial_hero_slots_insert;
--> statement-breakpoint
CREATE TRIGGER official_media_editorial_hero_slots_insert
BEFORE INSERT ON official_channel_media_editorial_versions
WHEN NOT EXISTS (SELECT 1 FROM official_media_editorial_founding_artwork f WHERE f.media_id=NEW.media_id AND f.pattern IS NOT NULL AND NEW.card_artwork_path LIKE f.pattern)
 AND NOT EXISTS (
  SELECT 1 FROM official_media_editorial_founding_artwork f
  JOIN channel_public_profiles profile ON profile.channel_id=f.channel_id AND profile.organization_id=f.organization_id
  WHERE f.media_id=NEW.media_id
    AND EXISTS (SELECT 1 FROM json_each(profile.published_json,'$.artwork') required WHERE json_extract(required.value,'$.slot')='logo_on_light')
    AND EXISTS (SELECT 1 FROM json_each(profile.published_json,'$.disclosures') official WHERE json_extract(official.value,'$.kind')='official_channel_authorship' AND length(trim(json_extract(official.value,'$.text')))>0))
BEGIN SELECT RAISE(ABORT,'editorial artwork must belong to the film brand'); END;
