-- The round a player holds of a game that is played at any time. Each one finished is answered
-- with the next, which takes its place.
CREATE TABLE rounds (
  player INTEGER NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  game TEXT NOT NULL,
  -- What its chances come from, which is its name too.
  seed INTEGER NOT NULL,
  given_at INTEGER NOT NULL,
  -- The one before it, once there is one, so that its finish sent again is answered again.
  last_seed INTEGER,
  last_points INTEGER,
  PRIMARY KEY (player, game)
) STRICT, WITHOUT ROWID;

-- The round that can't be true, for a report of `scores` in such a game.
ALTER TABLE reports ADD COLUMN points INTEGER;
ALTER TABLE reports ADD COLUMN seconds INTEGER;
