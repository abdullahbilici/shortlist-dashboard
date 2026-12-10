-- Tags can be put in a custom order (dashboard, filters, chips). Start alphabetical.
ALTER TABLE tags ADD COLUMN sort INTEGER NOT NULL DEFAULT 0;
UPDATE tags SET sort = (SELECT COUNT(*) FROM tags t2 WHERE t2.name < tags.name);
