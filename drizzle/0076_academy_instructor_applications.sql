-- Teach on TNGO: instructor sign-up and onboarding. Private records; never published.
CREATE TABLE academy_instructor_applications (
  id TEXT PRIMARY KEY NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted','onboarding','review','approved','declined')),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  country TEXT NOT NULL,
  channels_json TEXT NOT NULL,
  experience TEXT NOT NULL,
  credentials TEXT NOT NULL DEFAULT '',
  certification_links_json TEXT NOT NULL DEFAULT '[]',
  certification_files_json TEXT NOT NULL DEFAULT '[]',
  sample_video_url TEXT NOT NULL,
  social_links_json TEXT NOT NULL DEFAULT '[]',
  agreed_at TEXT NOT NULL,
  account_user_id TEXT,
  onboarding_json TEXT,
  payout_status TEXT NOT NULL DEFAULT 'not_started' CHECK(payout_status IN ('not_started','test_pending')),
  submitted_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX academy_instructor_applications_email ON academy_instructor_applications(email, submitted_at);
CREATE INDEX academy_instructor_applications_account ON academy_instructor_applications(account_user_id);
