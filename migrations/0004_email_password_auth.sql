ALTER TABLE users ADD COLUMN email TEXT;
ALTER TABLE users ADD COLUMN auth_version INTEGER NOT NULL DEFAULT 1;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_unique ON users(email COLLATE NOCASE) WHERE email IS NOT NULL;
ALTER TABLE registration_invites ADD COLUMN used_token TEXT;
CREATE TABLE IF NOT EXISTS email_verification_codes (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('REGISTER', 'RESET_PASSWORD')),
  code_hash TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  requested_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  consumed_at TEXT,
  consume_token TEXT
);
CREATE INDEX IF NOT EXISTS idx_email_codes_email_purpose_time ON email_verification_codes(email, purpose, requested_at);
CREATE INDEX IF NOT EXISTS idx_email_codes_ip_time ON email_verification_codes(ip_hash, requested_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_email_codes_consume_token ON email_verification_codes(consume_token) WHERE consume_token IS NOT NULL;
