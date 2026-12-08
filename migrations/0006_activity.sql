CREATE TABLE activity (
  id TEXT PRIMARY KEY,
  actor TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  context TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  link TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX activity_created ON activity(created_at DESC);

-- Backfill from what already exists so the feed is not empty.
INSERT INTO activity (id, actor, action, subject, context, detail, link, created_at)
SELECT 'a-' || i.id, i.created_by, 'item_created', i.title, COALESCE(n.title, ''), '', '/i/' || i.id, i.created_at
FROM items i LEFT JOIN needs n ON n.id = i.need_id;

INSERT INTO activity (id, actor, action, subject, context, detail, link, created_at)
SELECT 'a-' || p.id, p.author, 'post_created', i.title, '', substr(p.body, 1, 160), '/i/' || i.id, p.created_at
FROM posts p JOIN items i ON i.id = p.item_id;
