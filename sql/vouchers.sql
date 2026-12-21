CREATE TABLE IF NOT EXISTS umsha_voucher_links (
  voucher_id TEXT PRIMARY KEY,
  registration_id TEXT NOT NULL UNIQUE,
  linked_at TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS umsha_voucher_limits (
  scope TEXT PRIMARY KEY,
  slot INTEGER NOT NULL,
  hits INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS umsha_voucher_limit_expiry ON umsha_voucher_limits (expires_at);
