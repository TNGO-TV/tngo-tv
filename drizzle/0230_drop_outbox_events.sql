-- PH2 (Owner decision): Drop unused outbox_events table (no dispatcher ever read it).
DROP TABLE IF EXISTS outbox_events;
