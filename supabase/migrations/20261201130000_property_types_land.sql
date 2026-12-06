-- Property types, part 2 of 2 (24.11.2026, docs/property-types-extras-plan.md, PR 1). Applied (with the owner's OK)
-- right before PR 1 merges, after part 1 (20261201120000_property_types.sql): it renames data. Every Land / Plot
-- becomes a building plot, an agricultural plot or a forest by its land_kind (other or none: agricultural plot);
-- land_kind itself stays until a later PR. Then the type check allows the ten types only. use_fits_type() names only
-- apartment and house, so land had the other types' uses and nothing changes there. From now until PR 1 is merged the
-- app on main shows those plots without a type. A backup made before this is upgraded the same way by the app before
-- it is restored (upgradeBackupTypes in lib/restore.ts). Safe to dry-run in begin; … rollback; after part 1 (it needs part 1's types and trigger, so not alone):
-- the uses are checked against the new types at once below, not at commit.
update public.property
   set type = case land_kind when 'building' then 'building_plot' when 'forest' then 'forest' else 'agricultural_plot' end
 where type = 'land';
-- The renamed plots' uses fit their new types (KU005): run the deferred check now.
set constraints public.property_type_use_check immediate;

alter table public.property drop constraint property_type_check;
alter table public.property add constraint property_type_check check (type in (
  'apartment', 'house', 'business', 'building_plot', 'agricultural_plot', 'forest', 'garage', 'parking', 'storage', 'berth'
));
