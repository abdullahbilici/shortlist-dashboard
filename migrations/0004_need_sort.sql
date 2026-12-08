ALTER TABLE needs ADD COLUMN sort INTEGER NOT NULL DEFAULT 0;
UPDATE needs SET sort = (
  SELECT COUNT(*) FROM needs n2
  WHERE n2.room_id = needs.room_id
    AND (n2.created_at < needs.created_at OR (n2.created_at = needs.created_at AND n2.id < needs.id))
);
CREATE INDEX needs_room_sort ON needs(room_id, sort);
