CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT OR IGNORE INTO app_settings(key, value) VALUES ('registration_enabled', '0');

CREATE TABLE IF NOT EXISTS registration_invites (
  code_hash TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  used_at TEXT,
  used_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_registration_invites_expiry ON registration_invites(expires_at);

CREATE TABLE IF NOT EXISTS registration_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_hash TEXT NOT NULL,
  attempted_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_registration_attempts_ip_time ON registration_attempts(ip_hash, attempted_at);
