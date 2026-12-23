-- What a board shows of a player. The rest of them is far wider, and a board of everyone looks up
-- each who scored.
CREATE INDEX players_board ON players (id, dsp, username, removed_at);
-- A period's few who moved, without reading all who ever did.
CREATE INDEX moved_board ON moved (period, game);
