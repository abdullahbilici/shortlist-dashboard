-- A candidate can cover more needs than the one it is listed under (a furniture set covers the
-- sofa, the dining table, the chairs...). Its own need stays items.need_id; these are the others.
CREATE TABLE item_needs (
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  need_id TEXT NOT NULL REFERENCES needs(id) ON DELETE CASCADE,
  PRIMARY KEY (item_id, need_id)
);
CREATE INDEX item_needs_need ON item_needs(need_id);
