ALTER TABLE items ADD COLUMN sort INTEGER NOT NULL DEFAULT 0;

-- keep the order people saw so far (status first, newest first) as the starting manual order
UPDATE items SET sort = (
  SELECT rn FROM (
    SELECT id, ROW_NUMBER() OVER (
      PARTITION BY need_id
      ORDER BY CASE status WHEN 'bought' THEN 0 WHEN 'chosen' THEN 1 WHEN 'favorite' THEN 2 WHEN 'candidate' THEN 3 ELSE 4 END,
               created_at DESC
    ) AS rn
    FROM items
  ) ranked
  WHERE ranked.id = items.id
);

CREATE INDEX items_need_sort ON items(need_id, sort);
