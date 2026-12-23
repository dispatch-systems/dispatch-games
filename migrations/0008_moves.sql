-- What a member had in Dispatch's own games, until they first come here and it is their player's.
CREATE TABLE moves (
  -- Dispatch's own, as `dispatch_members` has them.
  dsp TEXT NOT NULL,
  member TEXT NOT NULL,
  -- Their `records` and `scores`, as JSON, by the names of the columns.
  data TEXT NOT NULL,
  PRIMARY KEY (dsp, member)
) STRICT, WITHOUT ROWID;
