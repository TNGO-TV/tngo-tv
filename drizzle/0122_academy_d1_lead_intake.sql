CREATE TABLE academy_instructor_applications_d1 (
 lead_id TEXT PRIMARY KEY REFERENCES course_leads(id),
 claim_token_hash TEXT NOT NULL, payload_json TEXT NOT NULL CHECK(json_valid(payload_json)),
 attachments_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(attachments_json)),
 onboarding_json TEXT CHECK(onboarding_json IS NULL OR json_valid(onboarding_json)),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX course_leads_free_account ON course_leads(account_user_id,course_id,kind) WHERE kind='free_lesson';
CREATE TABLE academy_lead_rate_limits (
 key_hash TEXT NOT NULL, window INTEGER NOT NULL, count INTEGER NOT NULL CHECK(count>0), PRIMARY KEY(key_hash,window)
);
