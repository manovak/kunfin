-- Where the property's photo sits in its header (Position photo): the point of the photo, in % of its width and height,
-- that sits at the same point of the header, and how far it is zoomed in about that point (100–200 %). None: centred,
-- not zoomed (every photo before 06.11.2026, and an older backup's), so restoring needs no change.
alter table public.property
  add column photo_x smallint check (photo_x between 0 and 100),
  add column photo_y smallint check (photo_y between 0 and 100),
  add column photo_zoom smallint check (photo_zoom between 100 and 200);
