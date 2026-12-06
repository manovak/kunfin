-- Land / Plot (05.11.2026): a plot's size and what kind of land it is. Both optional and shown only for a property of
-- type land; only adds, so today's app keeps working (it sends neither) and every row keeps what it has.
alter table public.property
  add column plot_area numeric(10,2) check (plot_area > 0), -- m²
  add column land_kind text check (land_kind in ('building', 'agricultural', 'forest', 'other'));
