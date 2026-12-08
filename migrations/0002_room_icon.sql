ALTER TABLE rooms RENAME COLUMN emoji TO icon;
UPDATE rooms SET icon = 'package';
