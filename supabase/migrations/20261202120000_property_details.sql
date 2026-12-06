-- Property details (24.11.2026, docs/property-types-extras-plan.md, PR 2): what the Add property wizard asks for. A
-- garage, parking space or storage room has a number (space_number, "P-14"); a berth has a length and a width in
-- metres; setup_hidden_at is when the owners hid the "Finish setting up" card on the property's page. All optional
-- and only added, so the app still on main keeps working on the same database and every row keeps what it has. None
-- of it is personal data. Backup and restore need no change: restore_backup fills each row from its JSON with
-- jsonb_populate_recordset, so an older backup without these keys restores them as null.
alter table public.property
  add column space_number text check (char_length(space_number) <= 20),
  add column berth_length numeric(5,2) check (berth_length > 0 and berth_length <= 100), -- m
  add column berth_width numeric(5,2) check (berth_width > 0 and berth_width <= 100),    -- m
  add column setup_hidden_at timestamptz;
