-- The DSPs on Dispatch that have ever had Games there, as it last said they are.
CREATE TABLE dispatch_dsps (
  -- Dispatch's own.
  id TEXT PRIMARY KEY,
  -- Which one it is here. Nothing until it is linked, and again if that one is deleted.
  dsp INTEGER UNIQUE REFERENCES dsps (id) ON DELETE SET NULL,
  -- Whether Games is on there: with a DSP here it is then linked, and without one it waits.
  is_on INTEGER NOT NULL CHECK (is_on IN (0, 1)),
  -- Whether its people here are as Dispatch last said. While Games is off others may change them.
  is_told INTEGER NOT NULL DEFAULT 0 CHECK (is_told IN (0, 1)),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  station TEXT NOT NULL,
  -- The address of its dashboard.
  home TEXT NOT NULL,
  -- When Dispatch said so, so nothing it said before that is taken after it.
  said_at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

-- Whoever has opened the site from a dashboard.
CREATE TABLE dispatch_members (
  dsp TEXT NOT NULL REFERENCES dispatch_dsps (id) ON DELETE CASCADE,
  -- Dispatch's own.
  member TEXT NOT NULL,
  -- Who they are here, once they have picked a username.
  player INTEGER UNIQUE REFERENCES players (id) ON DELETE SET NULL,
  -- Whether they still may open it. Of someone who may not, only this is kept.
  here INTEGER NOT NULL CHECK (here IN (0, 1)),
  first TEXT NOT NULL,
  last TEXT NOT NULL,
  owner INTEGER NOT NULL CHECK (owner IN (0, 1)),
  -- An owner's own.
  email TEXT,
  -- When they last got a player here. A pass from before that is spent.
  arrived_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (dsp, member)
) STRICT, WITHOUT ROWID;

-- The tickets that were used, until they would have ended by themselves.
CREATE TABLE dispatch_tickets (
  id TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

-- Every DSP's short code on Dispatch, which nobody can claim here.
CREATE TABLE dispatch_codes (
  code TEXT PRIMARY KEY
) STRICT, WITHOUT ROWID;
