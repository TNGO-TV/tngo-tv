-- Owner decision 8 Dec 2026: the Google Drive import of founding-brand media and the broadcast
-- backup capture were never connected and their code is deleted. Drop their tables (and with them
-- their triggers and indexes). Children go before parents so foreign keys hold.
DROP TABLE IF EXISTS drive_transfer_items;
DROP TABLE IF EXISTS drive_transfer_runs;
DROP TABLE IF EXISTS drive_transfer_oauth_states;
DROP TABLE IF EXISTS drive_transfer_secret_versions;
DROP TABLE IF EXISTS drive_transfer_connections;
DROP TABLE IF EXISTS drive_intake_events;
DROP TABLE IF EXISTS drive_intake_items;
DROP TABLE IF EXISTS drive_intake_runs;
DROP TABLE IF EXISTS drive_intake_sources;
DROP TABLE IF EXISTS broadcast_capture_control_attempts;
DROP TABLE IF EXISTS broadcast_capture_receipts;
DROP TABLE IF EXISTS broadcast_capture_sessions;
