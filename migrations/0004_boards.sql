-- The leaderboards other DSPs see, as last made. Everyone is shown the same one for a minute.
CREATE TABLE boards (
  -- Whose, the period and the game, such as `station:DNX4 2026-12 wordy`.
  key TEXT PRIMARY KEY,
  made_at INTEGER NOT NULL,
  data TEXT NOT NULL
) STRICT, WITHOUT ROWID;

CREATE INDEX dsps_station ON dsps (station);

-- The games nobody is shown.
CREATE TABLE hidden (
  game TEXT PRIMARY KEY
) STRICT, WITHOUT ROWID;

-- Days in a row a player scored the most a day can.
ALTER TABLE records ADD COLUMN perfect INTEGER NOT NULL DEFAULT 0;

-- The platform owner's ways in: `opening`, a link that works once, and the `session` it is
-- traded for.
CREATE TABLE admins (
  -- The SHA-256 of what is held.
  token TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('opening', 'session')),
  expires_at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

-- What the platform owner did.
CREATE TABLE admin_log (
  id INTEGER PRIMARY KEY,
  action TEXT NOT NULL,
  subject TEXT NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;
