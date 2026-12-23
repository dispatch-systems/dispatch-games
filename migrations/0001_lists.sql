-- What the daily games are made from, such as Wordy's answers and Categories' puzzles. The real
-- ones are private, written here from a repository of their own.
-- An item is never deleted, only retired, so a day already made from it stays as it was.
CREATE TABLE lists (
  game TEXT NOT NULL,
  item TEXT NOT NULL,
  data TEXT NOT NULL,
  retired INTEGER NOT NULL DEFAULT 0 CHECK (retired IN (0, 1)),
  PRIMARY KEY (game, item)
) STRICT, WITHOUT ROWID;
