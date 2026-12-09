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
-- Builds (T-139): a named parts list for one PC, with an optional target total in euro cents.
CREATE TABLE IF NOT EXISTS build (
  id INTEGER PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES account(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  target INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS build_account ON build(account_id);
-- One part in a build: how many (two of one drive count twice), and the shop it is pinned to, if any.
CREATE TABLE IF NOT EXISTS build_item (
  id INTEGER PRIMARY KEY,
  build_id INTEGER NOT NULL REFERENCES build(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  part_id TEXT NOT NULL,
  label TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 16),
  shop TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (build_id, part_id)
);
CREATE INDEX IF NOT EXISTS build_item_build ON build_item(build_id);
-- Builds others can see (T-165): a build is in All Builds from shared_at until its owner stops sharing it.
CREATE TABLE IF NOT EXISTS build_share (
  build_id INTEGER PRIMARY KEY REFERENCES build(id) ON DELETE CASCADE,
  shared_at TEXT NOT NULL
);
-- The owner's picture of a build, a JPEG the site has made small. updated_at tells browsers a new one is there.
CREATE TABLE IF NOT EXISTS build_image (
  build_id INTEGER PRIMARY KEY REFERENCES build(id) ON DELETE CASCADE,
  data BLOB NOT NULL,
  updated_at TEXT NOT NULL
);
-- The owner's description of a build (T-304), shown on its This Build page; no row when it has none.
CREATE TABLE IF NOT EXISTS build_note (
  build_id INTEGER PRIMARY KEY REFERENCES build(id) ON DELETE CASCADE,
  description TEXT NOT NULL
);
-- One vote per account per shared build, for "Highest rated".
CREATE TABLE IF NOT EXISTS build_vote (
  build_id INTEGER NOT NULL REFERENCES build(id) ON DELETE CASCADE,
  account_id INTEGER NOT NULL REFERENCES account(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (build_id, account_id)
);
CREATE INDEX IF NOT EXISTS build_vote_account ON build_vote(account_id);
-- Featured builds (T-186): shared builds the owner account picked, shown first in All Builds. Taken off when unshared.
CREATE TABLE IF NOT EXISTS build_feature (
  build_id INTEGER PRIMARY KEY REFERENCES build(id) ON DELETE CASCADE,
  featured_at TEXT NOT NULL
);
-- The owner account's template builds, one per budget in euro cents, whose parts the scheduled run keeps up to date.
CREATE TABLE IF NOT EXISTS build_template (
  build_id INTEGER PRIMARY KEY REFERENCES build(id) ON DELETE CASCADE,
  budget INTEGER NOT NULL UNIQUE
);
-- A person's own alert settings (T-198): the % a tracked part must be under the next cheapest shop, the % a build's
-- total must fall, and whether part and build alerts are sent at all. discord_user: the Discord member their #alerts
-- channel is for, so the site can hide shared channels from them. No row means the defaults.
CREATE TABLE IF NOT EXISTS alert_pref (
  account_id INTEGER PRIMARY KEY REFERENCES account(id) ON DELETE CASCADE,
  deal_pct INTEGER NOT NULL DEFAULT 5 CHECK (deal_pct BETWEEN 1 AND 90),
  build_pct INTEGER NOT NULL DEFAULT 5 CHECK (build_pct BETWEEN 1 AND 90),
  parts_on INTEGER NOT NULL DEFAULT 1,
  builds_on INTEGER NOT NULL DEFAULT 1,
  discord_user TEXT
);
