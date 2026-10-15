-- Private status record of a member post, plus TNGO's own copy of that post.
-- The copy is written in the same transaction. Stopping the record keeps the copy.
-- Registration, webmention, syndication, and photo posts stay off.
-- Friends, followers, and messages are not stored here.

CREATE TABLE known_record_control (
  id TEXT PRIMARY KEY NOT NULL CHECK(id = 'org_tngo'),
  recording INTEGER NOT NULL CHECK(recording IN (0, 1)),
  open_registration INTEGER NOT NULL CHECK(open_registration = 0),
  webmention INTEGER NOT NULL CHECK(webmention = 0),
  syndication INTEGER NOT NULL CHECK(syndication = 0),
  photo_posts INTEGER NOT NULL CHECK(photo_posts = 0),
  stopped_at TEXT,
  stopped_by TEXT,
  CHECK(
    (recording = 1 AND stopped_at IS NULL AND stopped_by IS NULL)
    OR (
      recording = 0
      AND stopped_at IS NOT NULL
      AND stopped_by IS NOT NULL
      AND length(stopped_by) BETWEEN 3 AND 200
      AND instr(stopped_by, '@') > 1
    )
  )
);

CREATE TABLE known_author_refs (
  account_user_id TEXT PRIMARY KEY NOT NULL CHECK(
    account_user_id LIKE 'clerk:user_%'
    AND length(account_user_id) BETWEEN 12 AND 191
    AND instr(account_user_id, '@') = 0
    AND account_user_id NOT GLOB '*[^A-Za-z0-9:_]*'
  ),
  known_owner TEXT NOT NULL UNIQUE CHECK(
    length(known_owner) = 36
    AND known_owner NOT GLOB '*[^0-9a-f-]*'
    AND substr(known_owner, 9, 1) = '-'
    AND substr(known_owner, 14, 1) = '-'
    AND substr(known_owner, 19, 1) = '-'
    AND substr(known_owner, 24, 1) = '-'
    AND known_owner <> account_user_id
  ),
  created_at TEXT NOT NULL CHECK(length(created_at) BETWEEN 20 AND 40)
);

CREATE TABLE member_posts (
  id TEXT PRIMARY KEY NOT NULL CHECK(
    length(id) = 36
    AND id NOT GLOB '*[^0-9a-f-]*'
    AND substr(id, 9, 1) = '-'
    AND substr(id, 14, 1) = '-'
    AND substr(id, 19, 1) = '-'
    AND substr(id, 24, 1) = '-'
  ),
  organization_id TEXT NOT NULL DEFAULT 'org_tngo' CHECK(organization_id = 'org_tngo'),
  account_user_id TEXT NOT NULL CHECK(
    account_user_id LIKE 'clerk:user_%'
    AND length(account_user_id) BETWEEN 12 AND 191
    AND instr(account_user_id, '@') = 0
    AND account_user_id NOT GLOB '*[^A-Za-z0-9:_]*'
  ),
  body TEXT NOT NULL CHECK(
    length(trim(body)) BETWEEN 1 AND 500
    AND instr(lower(body), 'data:image') = 0
    AND instr(lower(body), '<img') = 0
    AND instr(body, '![') = 0
  ),
  hashtags_json TEXT NOT NULL CHECK(
    json_valid(hashtags_json)
    AND json_type(hashtags_json) = 'array'
    AND json_array_length(hashtags_json) <= 8
  ),
  links_json TEXT NOT NULL CHECK(
    json_valid(links_json)
    AND json_type(links_json) = 'array'
    AND json_array_length(links_json) <= 5
  ),
  known_uuid TEXT UNIQUE CHECK(
    known_uuid IS NULL
    OR (
      length(known_uuid) = 36
      AND known_uuid NOT GLOB '*[^0-9a-f-]*'
      AND substr(known_uuid, 9, 1) = '-'
      AND substr(known_uuid, 14, 1) = '-'
      AND substr(known_uuid, 19, 1) = '-'
      AND substr(known_uuid, 24, 1) = '-'
      AND known_uuid <> id
    )
  ),
  source TEXT NOT NULL CHECK(source IN ('known_copy', 'tngo')),
  idempotency_key TEXT NOT NULL CHECK(
    length(idempotency_key) BETWEEN 8 AND 80
    AND idempotency_key NOT GLOB '*[^A-Za-z0-9_-]*'
  ),
  written_at TEXT NOT NULL CHECK(length(written_at) BETWEEN 20 AND 40),
  CHECK(source <> 'known_copy' OR known_uuid IS NOT NULL),
  CHECK(source <> 'tngo' OR known_uuid IS NULL),
  UNIQUE(account_user_id, idempotency_key)
);

CREATE INDEX member_posts_member_written ON member_posts(account_user_id, written_at DESC, id DESC);

CREATE TABLE known_status_records (
  uuid TEXT PRIMARY KEY NOT NULL CHECK(
    length(uuid) = 36
    AND uuid NOT GLOB '*[^0-9a-f-]*'
    AND substr(uuid, 9, 1) = '-'
    AND substr(uuid, 14, 1) = '-'
    AND substr(uuid, 19, 1) = '-'
    AND substr(uuid, 24, 1) = '-'
  ),
  entity_subtype TEXT NOT NULL CHECK(entity_subtype = 'IdnoPlugins\Status\Status'),
  known_owner TEXT NOT NULL REFERENCES known_author_refs(known_owner),
  body TEXT NOT NULL CHECK(
    length(trim(body)) BETWEEN 1 AND 500
    AND instr(lower(body), 'data:image') = 0
    AND instr(lower(body), '<img') = 0
    AND instr(body, '![') = 0
  ),
  hashtags_json TEXT NOT NULL CHECK(
    json_valid(hashtags_json)
    AND json_type(hashtags_json) = 'array'
    AND json_array_length(hashtags_json) <= 8
  ),
  links_json TEXT NOT NULL CHECK(
    json_valid(links_json)
    AND json_type(links_json) = 'array'
    AND json_array_length(links_json) <= 5
  ),
  access TEXT NOT NULL CHECK(access = 'SITE'),
  publish_status TEXT NOT NULL CHECK(publish_status = 'published'),
  created TEXT NOT NULL CHECK(length(created) BETWEEN 20 AND 40),
  updated TEXT NOT NULL CHECK(updated = created),
  FOREIGN KEY (uuid) REFERENCES member_posts(known_uuid)
);

CREATE INDEX known_status_records_created ON known_status_records(created DESC, uuid DESC);

CREATE TRIGGER member_posts_match_recording
BEFORE INSERT ON member_posts
WHEN (NEW.source = 'tngo' AND (SELECT recording FROM known_record_control WHERE id = 'org_tngo') = 1)
  OR (NEW.source = 'known_copy' AND (SELECT recording FROM known_record_control WHERE id = 'org_tngo') <> 1)
BEGIN SELECT RAISE(ABORT, 'member post source does not match the record'); END;

CREATE TRIGGER member_posts_no_update
BEFORE UPDATE ON member_posts
BEGIN SELECT RAISE(ABORT, 'member post copy is kept'); END;

CREATE TRIGGER member_posts_no_delete
BEFORE DELETE ON member_posts
BEGIN SELECT RAISE(ABORT, 'member post copy is kept'); END;

CREATE TRIGGER known_status_only_while_recording
BEFORE INSERT ON known_status_records
WHEN (SELECT recording FROM known_record_control WHERE id = 'org_tngo') <> 1
BEGIN SELECT RAISE(ABORT, 'private record is stopped'); END;

CREATE TRIGGER known_status_requires_member_copy
AFTER INSERT ON known_status_records
WHEN NOT EXISTS (
  SELECT 1
  FROM member_posts post
  JOIN known_author_refs author ON author.account_user_id = post.account_user_id
  WHERE post.known_uuid = NEW.uuid
    AND post.source = 'known_copy'
    AND post.body = NEW.body
    AND post.hashtags_json = NEW.hashtags_json
    AND post.links_json = NEW.links_json
    AND post.written_at = NEW.created
    AND author.known_owner = NEW.known_owner
)
BEGIN SELECT RAISE(ABORT, 'member post copy is required'); END;

CREATE TRIGGER known_status_records_no_update
BEFORE UPDATE ON known_status_records
BEGIN SELECT RAISE(ABORT, 'private status record is kept'); END;

CREATE TRIGGER known_status_records_no_delete
BEFORE DELETE ON known_status_records
BEGIN SELECT RAISE(ABORT, 'private status record is kept'); END;

CREATE TRIGGER known_author_refs_no_update
BEFORE UPDATE ON known_author_refs
BEGIN SELECT RAISE(ABORT, 'private author ref is kept'); END;

CREATE TRIGGER known_author_refs_no_delete
BEFORE DELETE ON known_author_refs
BEGIN SELECT RAISE(ABORT, 'private author ref is kept'); END;

CREATE TRIGGER known_record_control_no_delete
BEFORE DELETE ON known_record_control
BEGIN SELECT RAISE(ABORT, 'private record control is kept'); END;

CREATE TRIGGER known_record_stop_keeps_every_copy
BEFORE UPDATE ON known_record_control
WHEN NEW.recording = 0 AND EXISTS (
  SELECT 1 FROM known_status_records status
  WHERE NOT EXISTS (
    SELECT 1 FROM member_posts post
    WHERE post.known_uuid = status.uuid
      AND post.source = 'known_copy'
      AND post.body = status.body
      AND post.hashtags_json = status.hashtags_json
      AND post.links_json = status.links_json
  )
)
BEGIN SELECT RAISE(ABORT, 'member post copy is required'); END;

CREATE TRIGGER known_record_control_stop_only
BEFORE UPDATE ON known_record_control
WHEN OLD.recording = 0
  OR NEW.recording <> 0
  OR NEW.id <> OLD.id
  OR NEW.open_registration <> 0
  OR NEW.webmention <> 0
  OR NEW.syndication <> 0
  OR NEW.photo_posts <> 0
  OR NEW.stopped_at IS NULL
  OR NEW.stopped_by IS NULL
BEGIN SELECT RAISE(ABORT, 'private record stops once'); END;

INSERT INTO known_record_control (id, recording, open_registration, webmention, syndication, photo_posts)
VALUES ('org_tngo', 1, 0, 0, 0, 0);
