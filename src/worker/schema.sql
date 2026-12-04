-- Accounts and tracked lists (T-120, T-148). Applied with: npx wrangler d1 execute part-prices --remote --file src/worker/schema.sql
-- Anyone can sign up with a username and password (owner's choice, 04 Dec). Removing someone sets revoked_at.
CREATE TABLE IF NOT EXISTS account (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  -- pbkdf2-sha256$<iterations>$<salt>$<hash>, both base64url: the password itself is never kept.
  password_hash TEXT NOT NULL,
  webhook TEXT,
  created_at TEXT NOT NULL,
  revoked_at TEXT
);
-- Recent wrong passwords per username and sign-ups per address, to slow down guessing and mass sign-ups.
CREATE TABLE IF NOT EXISTS attempt (
  key TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS attempt_key ON attempt(key, at);
-- Session tokens are kept only as SHA-256 hashes, so a copy of the database cannot log anyone in.
CREATE TABLE IF NOT EXISTS session (
  token_hash TEXT PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES account(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  last_seen TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS session_account ON session(account_id);
CREATE TABLE IF NOT EXISTS list (
  id INTEGER PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES account(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS list_account ON list(account_id);
-- A tracked part (part_id) or a saved filter (query, the category page's address after the "?"). Targets are euro cents.
CREATE TABLE IF NOT EXISTS list_item (
  id INTEGER PRIMARY KEY,
  list_id INTEGER NOT NULL REFERENCES list(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('part', 'watch')),
  category TEXT NOT NULL,
  part_id TEXT,
  query TEXT,
  label TEXT NOT NULL,
  target INTEGER,
  created_at TEXT NOT NULL,
  CHECK ((kind = 'part' AND part_id IS NOT NULL) OR (kind = 'watch' AND query IS NOT NULL)),
  UNIQUE (list_id, part_id)
);
CREATE INDEX IF NOT EXISTS list_item_list ON list_item(list_id);
