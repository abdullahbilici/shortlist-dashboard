-- Uploaded photos live in D1 (compressed client-side to ~50-150 KB), so no R2 bucket is needed.
CREATE TABLE images (
  id TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  data BLOB NOT NULL,
  created_by TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

ALTER TABLE posts ADD COLUMN image_url TEXT NOT NULL DEFAULT '';
