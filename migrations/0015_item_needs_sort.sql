-- A candidate in several needs is listed in each of them as an equal; each need keeps its own order.
ALTER TABLE item_needs ADD COLUMN sort INTEGER NOT NULL DEFAULT 0;
