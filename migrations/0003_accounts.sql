-- A verified DSP's new name, code or station, as JSON, until it is approved.
ALTER TABLE dsps ADD COLUMN wanted TEXT;
-- When verifying it was declined, which leaves it playing by itself.
ALTER TABLE dsps ADD COLUMN declined_at INTEGER;

-- Wrong passwords in a row, and when the last was.
ALTER TABLE players ADD COLUMN tries INTEGER NOT NULL DEFAULT 0;
ALTER TABLE players ADD COLUMN tried_at INTEGER NOT NULL DEFAULT 0;

-- The code last emailed to an address, and how it is going.
CREATE TABLE codes (
  email TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  tries INTEGER NOT NULL DEFAULT 0,
  sent_at INTEGER NOT NULL,
  -- How many went to it on `day`.
  day TEXT NOT NULL,
  sent INTEGER NOT NULL DEFAULT 1
) STRICT, WITHOUT ROWID;

-- What a page holds once an address is proven, to be let do one thing for it.
CREATE TABLE passes (
  -- The SHA-256 of what is held.
  token TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

-- The link a player may set a new password with.
CREATE TABLE resets (
  player INTEGER PRIMARY KEY REFERENCES players (id) ON DELETE CASCADE,
  -- The SHA-256 of the link's end.
  token TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL
) STRICT;
-- It ends once used, and once they aren't who their DSP's manager made it for.
CREATE TRIGGER resets_end AFTER UPDATE OF password, dsp, role, removed_at ON players
BEGIN
  DELETE FROM resets WHERE player=NEW.id;
END;

-- A DSP has one owner.
CREATE UNIQUE INDEX players_owner ON players (dsp) WHERE role='owner';

-- What a player earned at a DSP they have since left, which stays in its total. `scores` has all
-- they ever earned, so the rest of that is their present DSP's.
CREATE TABLE moved (
  -- It may be deleted since, and what was earned there is still not their present one's.
  dsp INTEGER NOT NULL,
  period TEXT NOT NULL,
  game TEXT NOT NULL,
  player INTEGER NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  points INTEGER NOT NULL,
  share INTEGER NOT NULL,
  PRIMARY KEY (dsp, period, game, player)
) STRICT, WITHOUT ROWID;
CREATE INDEX moved_player ON moved (player, period, game);

-- What the platform owner is asked to look at.
CREATE TABLE reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  -- `username` may be a bad one, `scores` can't be true, `dsp` is someone else's.
  kind TEXT NOT NULL CHECK (kind IN ('username', 'scores', 'dsp')),
  dsp INTEGER NOT NULL REFERENCES dsps (id) ON DELETE CASCADE,
  player INTEGER REFERENCES players (id) ON DELETE CASCADE,
  -- The game, or the address of who says so.
  detail TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
) STRICT;
CREATE UNIQUE INDEX reports_once ON reports (kind, dsp, coalesce(player, 0), detail);
