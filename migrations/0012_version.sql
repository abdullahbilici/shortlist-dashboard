-- A counter bumped on every write, so clients can cheaply tell whether anything changed.
CREATE TABLE meta (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
INSERT INTO meta (key, value) VALUES ('version', 1);
