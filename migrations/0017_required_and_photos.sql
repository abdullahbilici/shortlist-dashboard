-- Needs are required (default) or optional; a plan's missing needs only count the required ones.
ALTER TABLE needs ADD COLUMN required INTEGER NOT NULL DEFAULT 1;

-- A candidate can have several photos (JSON array of URLs, cover first); image_url stays the cover.
ALTER TABLE items ADD COLUMN photos TEXT NOT NULL DEFAULT '[]';
UPDATE items SET photos = json_array(image_url) WHERE image_url != '';
