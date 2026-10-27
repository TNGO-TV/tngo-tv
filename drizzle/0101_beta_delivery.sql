CREATE TABLE beta_delivery_queue (
 id TEXT PRIMARY KEY NOT NULL,
 email TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('viewer','brand','creator','instructor')),
 brand TEXT,
 actor TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','sending','sent','failed')),
 invite_id TEXT REFERENCES beta_invites(id),
 message_id TEXT UNIQUE,
 failure TEXT,
 lease_until TEXT,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX beta_queue_pending_email ON beta_delivery_queue(email) WHERE state IN ('queued','sending','sent');
CREATE INDEX beta_queue_dispatch ON beta_delivery_queue(state,created_at);
CREATE TABLE beta_delivery_control (id INTEGER PRIMARY KEY CHECK(id=1), next_send_at INTEGER NOT NULL);
INSERT INTO beta_delivery_control VALUES(1,0);
