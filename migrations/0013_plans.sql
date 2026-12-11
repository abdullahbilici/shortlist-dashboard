-- Plans: named combinations of candidates ("this sofa with that TV"). Being "chosen" now means
-- being in a plan; bought/rejected/favorite stay on the candidate itself because they are facts
-- about the candidate, not about one combination.
CREATE TABLE plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE plan_items (
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  PRIMARY KEY (plan_id, item_id)
);
CREATE INDEX plan_items_item ON plan_items(item_id);

-- Everything chosen so far becomes the first plan.
INSERT INTO plans (id, name, sort, created_at, updated_at)
  VALUES ('plan-main', 'Ana plan', 0, CAST(unixepoch('subsec') * 1000 AS INTEGER), CAST(unixepoch('subsec') * 1000 AS INTEGER));
INSERT INTO plan_items (plan_id, item_id) SELECT 'plan-main', id FROM items WHERE status = 'chosen';
UPDATE items SET status = 'candidate' WHERE status = 'chosen';

-- "decided" is now worked out per plan; keep it stored only where someone set it by hand.
UPDATE needs SET status = 'open'
  WHERE status = 'decided' AND EXISTS (SELECT 1 FROM plan_items pi JOIN items i ON i.id = pi.item_id WHERE i.need_id = needs.id);
