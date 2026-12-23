-- How many days have had an item, so the least used come next.
ALTER TABLE lists ADD COLUMN uses INTEGER NOT NULL DEFAULT 0;

-- An id is never given again, here or to a player, so what named one gone names nobody.
CREATE TABLE dsps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  -- What its people sign in with, in capitals.
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  station TEXT NOT NULL,
  -- Only a verified DSP is on the boards other DSPs see.
  verified INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0, 1)),
  -- The end of its invite link. Replacing it ends the old link.
  invite TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
) STRICT;

CREATE TABLE players (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dsp INTEGER NOT NULL REFERENCES dsps (id) ON DELETE CASCADE,
  -- As it was typed. Two that differ only in capitals are the same.
  username TEXT NOT NULL COLLATE NOCASE,
  password TEXT NOT NULL,
  -- Shown inside their DSP alone.
  first_name TEXT NOT NULL DEFAULT '',
  last_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('owner', 'manager', 'player')),
  -- Only someone who claimed a DSP gave one.
  email TEXT,
  created_at INTEGER NOT NULL,
  -- When they were removed from the DSP. They may still sign in, to move to another.
  removed_at INTEGER,
  UNIQUE (dsp, username)
) STRICT;
CREATE INDEX players_email ON players (email) WHERE email IS NOT NULL;

CREATE TABLE sessions (
  -- The SHA-256 of what the browser holds.
  token TEXT PRIMARY KEY,
  player INTEGER NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  renewed_at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX sessions_player ON sessions (player);

-- What everyone gets on a day of a daily game. It holds the answer.
CREATE TABLE days (
  game TEXT NOT NULL,
  day TEXT NOT NULL,
  number INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (game, day)
) STRICT, WITHOUT ROWID;

-- A player's day of a daily game, and what it scored once it was over.
CREATE TABLE plays (
  player INTEGER NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  game TEXT NOT NULL,
  play TEXT NOT NULL,
  points INTEGER,
  -- By chance on each write, so what follows from a write can tell it was the one kept.
  stamp INTEGER NOT NULL,
  PRIMARY KEY (player, day, game)
) STRICT, WITHOUT ROWID;

-- A player's record in a daily game, over every day they have played.
CREATE TABLE records (
  player INTEGER NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  game TEXT NOT NULL,
  played INTEGER NOT NULL DEFAULT 0,
  -- Days in a row they finished, up to `finished`, the last of them.
  streak INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  finished TEXT NOT NULL DEFAULT '',
  -- What else the game counts, as JSON.
  totals TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY (player, game)
) STRICT, WITHOUT ROWID;

-- A player's points in a period: a day (2026-12-22), a month (2026-12) or `all`. `share` is the
-- same points with each day out of 100, and the game `overall` is every daily game's share.
CREATE TABLE scores (
  player INTEGER NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  period TEXT NOT NULL,
  game TEXT NOT NULL,
  points INTEGER NOT NULL,
  share INTEGER NOT NULL,
  PRIMARY KEY (player, period, game)
) STRICT, WITHOUT ROWID;
CREATE INDEX scores_board ON scores (period, game, points);
