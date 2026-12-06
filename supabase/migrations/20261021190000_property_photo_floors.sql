-- One photo per property, and the number of floors in its building (redesign, 21.10.2026).
-- photo_path: the file in the private "documents" bucket, under property-photos/<property id>/. It is opened only
-- through /properties/[id]/photo, which checks the login and sends a link that works for one minute.
-- building_floors: so the floor shows as "5/8". The existing property rules cover both columns (members read,
-- owners edit); the bucket's rules cover the files.
alter table public.property
  add column photo_path text check (char_length(photo_path) <= 300),
  add column building_floors smallint check (building_floors between 1 and 200);

-- Floors typed as "5/8" before this field existed: the floor becomes "5" and the building "8". Anything else
-- ("ground floor", "3") stays as it was.
update public.property
   set building_floors = trim(split_part(floor, '/', 2))::smallint,
       floor = trim(split_part(floor, '/', 1))
 where floor ~ '^\s*\d{1,3}\s*/\s*[1-9]\d?\s*$';
