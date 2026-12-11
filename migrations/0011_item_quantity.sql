-- How many of a candidate you would buy (6 chairs). Totals use price * quantity.
ALTER TABLE items ADD COLUMN quantity INTEGER NOT NULL DEFAULT 1;
