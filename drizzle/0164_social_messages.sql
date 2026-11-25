CREATE TABLE social_conversations (
 id TEXT PRIMARY KEY,
 first_profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 second_profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL,
 CHECK(first_profile_id < second_profile_id),
 UNIQUE(first_profile_id,second_profile_id)
);
CREATE TABLE social_messages (
 sequence INTEGER PRIMARY KEY AUTOINCREMENT,
 id TEXT NOT NULL UNIQUE,
 conversation_id TEXT NOT NULL REFERENCES social_conversations(id) ON DELETE CASCADE,
 sender_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 body TEXT NOT NULL DEFAULT '' CHECK(length(body)<=2000),
 flare_id TEXT REFERENCES social_flares(id) ON DELETE SET NULL,
  shared_flare INTEGER NOT NULL DEFAULT 0 CHECK(shared_flare IN (0,1)),
 status TEXT NOT NULL DEFAULT 'sent' CHECK(status IN('sent','removed')),
 created_at TEXT NOT NULL
);
CREATE INDEX social_message_history ON social_messages(conversation_id,sequence DESC);
CREATE TABLE social_message_reads (
 conversation_id TEXT NOT NULL REFERENCES social_conversations(id) ON DELETE CASCADE,
 profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 through_sequence INTEGER NOT NULL DEFAULT 0 CHECK(through_sequence>=0),
 muted INTEGER NOT NULL DEFAULT 0 CHECK(muted IN(0,1)),
 PRIMARY KEY(conversation_id,profile_id)
);
CREATE TABLE social_message_reports (
 id TEXT PRIMARY KEY,
 reporter_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 message_id TEXT NOT NULL REFERENCES social_messages(id) ON DELETE CASCADE,
 target_profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 reason TEXT NOT NULL,
 details TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','accepted','removed','banned')),
 resolved_by TEXT, created_at TEXT NOT NULL, resolved_at TEXT,
 UNIQUE(reporter_id,message_id)
);
CREATE INDEX social_message_moderation ON social_message_reports(status,created_at);
