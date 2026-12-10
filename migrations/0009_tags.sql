-- Free-text tags on needs (e.g. "olmazsa olmaz", "sonra"). A need can have several tags.
CREATE TABLE tags (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  created_at INTEGER NOT NULL
);

CREATE TABLE need_tags (
  need_id TEXT NOT NULL REFERENCES needs(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (need_id, tag_id)
);
CREATE INDEX need_tags_tag ON need_tags(tag_id);
