CREATE TABLE device_authorization_attempts (
  ip_hash TEXT NOT NULL,
  requested_at INTEGER NOT NULL
);
CREATE INDEX device_authorization_attempts_ip_time ON device_authorization_attempts(ip_hash, requested_at);
CREATE INDEX device_authorization_attempts_time ON device_authorization_attempts(requested_at);
