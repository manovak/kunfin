-- kunfin's tables on MySQL 8 or MariaDB 10.6+: the 29 tables of the Supabase version (supabase/migrations, 84 files
-- up to 20261211120000) as one starting point. Later changes are new files after this one; a file is never edited
-- once released (lib/db/migrate.ts runs each one once).
--
-- What differs from the Postgres version, and where those rules live now:
-- - Ids are varchar(36) uuids made by the app (not char: MariaDB won't index a generated column built on a char
--   column); codes (currency, country, kinds, slugs, tokens) are ascii_bin, so they compare case-sensitively; names
--   and notes are utf8mb4.
-- - Times are datetime(3) in UTC (every connection sets time_zone to +00:00); dates are date.
-- - jsonb and text[] are json, checked to be an object or an array; a list of allowed values is checked with
--   json_contains. Those checks are the table's, not the column's: on MariaDB a column's own check replaces the
--   json_valid check that marks it as json, and the column would come back as text.
-- - Partial unique indexes are unique indexes on virtual generated columns (null where the old index had no row).
-- - No ON DELETE actions: MySQL refuses them on a column a check uses, so the app removes a row's children in the
--   same transaction (lib/data).
-- - In the app, inside the transaction that writes, with the property's row locked (docs/hosting-move.md, section 4):
--   no two leases of a property overlap (Postgres: exclusion constraint); no two bookings of a property overlap; a
--   lease is cancelled only before it starts (needed Europe/Stockholm); the Row Level Security policies; the
--   functions, triggers and rule codes KU001-KU004.
-- - Logins (auth.users) arrive with Better Auth; until then the columns that pointed there (member.user_id,
--   created_by, done_by, uploaded_by) hold the id without a foreign key.

create table organization (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  name varchar(100) null check (char_length(name) >= 1),
  logo_path varchar(300) null,
  time_zone varchar(64) null check (char_length(time_zone) >= 1),
  slug varchar(60) character set ascii collate ascii_bin not null unique check (slug regexp '^[a-z0-9]+(-[a-z0-9]+)*$'),
  archived_at datetime(3) null,
  created_at datetime(3) not null default current_timestamp(3)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

create table member (
  user_id varchar(36) character set ascii collate ascii_bin not null primary key,
  display_name varchar(100) not null default '',
  locale varchar(2) character set ascii collate ascii_bin not null default 'en' check (locale in ('en', 'hr')),
  theme varchar(6) character set ascii collate ascii_bin not null default 'system' check (theme in ('system', 'light', 'dark')),
  display_currency char(3) character set ascii collate ascii_bin not null default 'EUR'
    check (display_currency in ('EUR', 'ALL', 'BAM', 'GBP', 'CZK', 'DKK', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'CHF')),
  is_admin boolean not null default false,
  removed_at datetime(3) null,
  last_company_id varchar(36) character set ascii collate ascii_bin null,
  getting_started_hidden_at datetime(3) null,
  motion varchar(6) character set ascii collate ascii_bin not null default 'system' check (motion in ('system', 'less')),
  shortcuts boolean not null default true,
  created_at datetime(3) not null default current_timestamp(3),
  foreign key (last_company_id) references organization (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

create table membership (
  organization_id varchar(36) character set ascii collate ascii_bin not null,
  user_id varchar(36) character set ascii collate ascii_bin not null,
  role varchar(6) character set ascii collate ascii_bin not null check (role in ('owner', 'editor', 'viewer')),
  primary key (organization_id, user_id),
  key membership_user (user_id),
  foreign key (organization_id) references organization (id),
  foreign key (user_id) references member (user_id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- Suppliers and contractors (the table kept its first name).
create table company (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  name varchar(200) not null check (char_length(name) >= 1),
  category varchar(11) character set ascii collate ascii_bin not null default 'bills' check (category in ('bills', 'maintenance')),
  website varchar(200) null check (website regexp '^https?://[^[:space:]]+$'),
  catalog_key varchar(83) character set ascii collate ascii_bin null check (catalog_key regexp '^[A-Z]{2}:[a-z0-9-]{1,80}$'),
  trades json not null default (json_array()),
  street varchar(200) null,
  postal_code varchar(20) null,
  city varchar(100) null,
  country char(2) character set ascii collate ascii_bin null check (country regexp '^[A-Z]{2}$'),
  notes varchar(2000) null,
  archived_at datetime(3) null,
  created_at datetime(3) not null default current_timestamp(3),
  constraint company_trades check (
    json_type(trades) = 'ARRAY'
    and json_contains(
      json_array('plumbing', 'electrical', 'heating', 'appliances', 'chimney', 'roofing', 'windows', 'carpentry', 'painting',
        'flooring', 'building', 'locksmith', 'cleaning', 'garden', 'pool', 'pest', 'handyman', 'other'),
      trades
    )
  )
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

create table company_contact (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  company_id varchar(36) character set ascii collate ascii_bin not null,
  name varchar(200) not null check (char_length(name) >= 1),
  role varchar(200) null,
  phone varchar(16) character set ascii collate ascii_bin null check (phone regexp '^[+][1-9][0-9]{6,14}$'),
  email varchar(254) null check (email regexp '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'),
  is_main boolean not null default false,
  -- One main contact per company (Postgres: unique index ... where is_main).
  main_key varchar(36) character set ascii collate ascii_bin as (case when is_main then company_id end) virtual,
  created_at datetime(3) not null default current_timestamp(3),
  key company_contact_company (company_id),
  unique key company_contact_one_main (main_key),
  foreign key (company_id) references company (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

create table property (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  organization_id varchar(36) character set ascii collate ascii_bin not null,
  name varchar(100) null check (char_length(name) >= 1),
  main_property_id varchar(36) character set ascii collate ascii_bin null,
  street varchar(200) not null check (char_length(street) >= 1),
  postal_code varchar(20) null,
  city varchar(100) not null check (char_length(city) >= 1),
  country char(2) character set ascii collate ascii_bin not null default 'HR' check (country in (
    'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL',
    'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'CH', 'GB', 'AL', 'BA', 'XK', 'ME', 'MK', 'RS'
  )),
  type varchar(17) character set ascii collate ascii_bin not null default 'apartment' check (type in (
    'apartment', 'house', 'business', 'building_plot', 'agricultural_plot', 'forest', 'garage', 'parking', 'storage', 'berth'
  )),
  floor varchar(20) null,
  building_floors smallint null check (building_floors between 1 and 200),
  living_area decimal(7, 2) null check (living_area > 0),
  plot_area decimal(10, 2) null check (plot_area > 0),
  rooms decimal(3, 1) null check (rooms > 0),
  year_built smallint null check (year_built between 1000 and 2100),
  space_number varchar(20) null,
  berth_length decimal(5, 2) null check (berth_length > 0 and berth_length <= 100),
  berth_width decimal(5, 2) null check (berth_width > 0 and berth_width <= 100),
  cadastral_parcel_number varchar(200) null,
  cadastral_office varchar(200) null,
  cadastral_branch varchar(200) null,
  cadastral_municipality varchar(200) null,
  land_register json not null default (json_object()),
  ownership varchar(4) character set ascii collate ascii_bin not null default 'own' check (ownership in ('own', 'rent')),
  housing varchar(8) character set ascii collate ascii_bin null check (housing in ('rented', 'loan', 'paid_off')),
  payment varchar(5) character set ascii collate ascii_bin null check (payment in ('cash', 'loan', 'other')),
  payment_note varchar(500) null check (char_length(payment_note) >= 1),
  currency char(3) character set ascii collate ascii_bin not null default 'EUR'
    check (currency in ('EUR', 'ALL', 'BAM', 'GBP', 'CZK', 'DKK', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'CHF')),
  purchase_year smallint null check (purchase_year between 1000 and 2100),
  purchase_price_cents bigint null check (purchase_price_cents > 0),
  own_funds_cents bigint null check (own_funds_cents >= 0),
  loan_amount_cents bigint null check (loan_amount_cents >= 0),
  loan_payment_cents bigint null check (loan_payment_cents >= 0),
  loan_start date null,
  loan_end date null,
  sold_on date null,
  sale_price_cents bigint null check (sale_price_cents >= 0),
  photo_path varchar(300) null,
  photo_x smallint null check (photo_x between 0 and 100),
  photo_y smallint null check (photo_y between 0 and 100),
  photo_zoom smallint null check (photo_zoom between 100 and 200),
  setup_hidden_at datetime(3) null,
  archived_at datetime(3) null,
  created_at datetime(3) not null default current_timestamp(3),
  constraint property_loan_dates check (loan_start is null or loan_end is null or loan_end >= loan_start),
  constraint property_land_register check (json_type(land_register) = 'OBJECT'),
  key property_organization (organization_id),
  key property_main (main_property_id),
  foreign key (organization_id) references organization (id),
  foreign key (main_property_id) references property (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- Which main property an extra belonged to, from when.
create table property_link (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  property_id varchar(36) character set ascii collate ascii_bin not null,
  main_property_id varchar(36) character set ascii collate ascii_bin null,
  valid_from date not null,
  created_at datetime(3) not null default current_timestamp(3),
  unique key property_link_from (property_id, valid_from),
  key property_link_main (main_property_id),
  foreign key (property_id) references property (id),
  foreign key (main_property_id) references property (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

create table property_use (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  property_id varchar(36) character set ascii collate ascii_bin not null,
  `use` varchar(12) character set ascii collate ascii_bin not null check (`use` in (
    'long_term', 'short_term', 'primary_home', 'holiday_home', 'not_in_use', 'own_use'
  )),
  valid_from date not null,
  created_at datetime(3) not null default current_timestamp(3),
  unique key property_use_from (property_id, valid_from),
  foreign key (property_id) references property (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

create table lease (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  property_id varchar(36) character set ascii collate ascii_bin not null,
  start_date date not null,
  end_date date null,
  notice_months smallint null check (notice_months between 0 and 24),
  due_day smallint null check (due_day between 1 and 31),
  deposit_cents integer null check (deposit_cents >= 0),
  deposit_paid_on date null,
  deposit_returned_cents integer null check (deposit_returned_cents >= 0),
  deposit_returned_on date null,
  deposit_return_note varchar(500) null,
  currency char(3) character set ascii collate ascii_bin not null default 'EUR'
    check (currency in ('EUR', 'ALL', 'BAM', 'GBP', 'CZK', 'DKK', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'CHF')),
  cancelled_at datetime(3) null,
  documents_review_after date null,
  created_at datetime(3) not null default current_timestamp(3),
  constraint lease_dates check (end_date is null or end_date >= start_date),
  constraint lease_deposit_returned_check check (deposit_returned_cents <= coalesce(deposit_cents, 0)),
  constraint lease_deposit_paid_check check (deposit_paid_on is null or deposit_cents is not null),
  key lease_property (property_id, start_date),
  foreign key (property_id) references property (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

create table tenant (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  lease_id varchar(36) character set ascii collate ascii_bin not null,
  first_name varchar(100) not null check (char_length(first_name) >= 1),
  last_name varchar(100) not null check (char_length(last_name) >= 1),
  phone varchar(40) null,
  email varchar(200) null,
  oib char(11) character set ascii collate ascii_bin null check (oib regexp '^[0-9]{11}$'),
  removed_at datetime(3) null,
  contact_cleared_at datetime(3) null,
  review_after date null,
  created_at datetime(3) not null default current_timestamp(3),
  key tenant_lease (lease_id),
  foreign key (lease_id) references lease (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

create table rent_period (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  lease_id varchar(36) character set ascii collate ascii_bin not null,
  valid_from date not null,
  amount_cents integer not null check (amount_cents > 0),
  currency char(3) character set ascii collate ascii_bin not null default 'EUR'
    check (currency in ('EUR', 'ALL', 'BAM', 'GBP', 'CZK', 'DKK', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'CHF')),
  created_at datetime(3) not null default current_timestamp(3),
  unique key rent_period_from (lease_id, valid_from),
  foreign key (lease_id) references lease (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- The rental agreement of a home the owners rent (or of a rented extra: extra_id).
create table home_lease (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  property_id varchar(36) character set ascii collate ascii_bin not null,
  extra_id varchar(36) character set ascii collate ascii_bin null,
  landlord_name varchar(200) null check (char_length(landlord_name) >= 1),
  start_date date not null,
  end_date date null,
  notice_months smallint null check (notice_months between 0 and 24),
  due_day smallint null check (due_day between 1 and 31),
  deposit_cents integer null check (deposit_cents >= 0),
  deposit_paid_on date null,
  deposit_returned_cents integer null check (deposit_returned_cents >= 0),
  deposit_returned_on date null,
  currency char(3) character set ascii collate ascii_bin not null default 'EUR'
    check (currency in ('EUR', 'ALL', 'BAM', 'GBP', 'CZK', 'DKK', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'CHF')),
  cancelled_at datetime(3) null,
  -- One open agreement for the home itself and one per extra (Postgres: two partial unique indexes).
  open_own_key varchar(36) character set ascii collate ascii_bin
    as (case when cancelled_at is null and extra_id is null then property_id end) virtual,
  open_extra_key varchar(36) character set ascii collate ascii_bin
    as (case when cancelled_at is null then extra_id end) virtual,
  created_at datetime(3) not null default current_timestamp(3),
  constraint home_lease_dates check (end_date is null or end_date >= start_date),
  constraint home_lease_deposit_paid check (deposit_paid_on is null or deposit_cents is not null),
  constraint home_lease_deposit_returned_both check ((deposit_returned_cents is null) = (deposit_returned_on is null)),
  constraint home_lease_deposit_returned check (
    deposit_returned_cents is null or (deposit_cents is not null and deposit_returned_cents <= deposit_cents)
  ),
  constraint home_lease_landlord_needed check (landlord_name is not null or extra_id is not null),
  key home_lease_property (property_id),
  unique key home_lease_one_open_own (open_own_key),
  unique key home_lease_one_open_extra (open_extra_key),
  foreign key (property_id) references property (id),
  foreign key (extra_id) references property (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

create table home_rent (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  home_lease_id varchar(36) character set ascii collate ascii_bin not null,
  valid_from date not null,
  amount_cents integer not null check (amount_cents > 0),
  currency char(3) character set ascii collate ascii_bin not null default 'EUR'
    check (currency in ('EUR', 'ALL', 'BAM', 'GBP', 'CZK', 'DKK', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'CHF')),
  created_at datetime(3) not null default current_timestamp(3),
  unique key home_rent_from (home_lease_id, valid_from),
  foreign key (home_lease_id) references home_lease (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- A month of rent marked paid: of a home the owners rent (home_lease_id) or of a tenant's lease (lease_id).
create table rent_payment (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  home_lease_id varchar(36) character set ascii collate ascii_bin null,
  lease_id varchar(36) character set ascii collate ascii_bin null,
  month date not null check (dayofmonth(month) = 1),
  paid_on date not null,
  created_by varchar(36) character set ascii collate ascii_bin not null,
  created_at datetime(3) not null default current_timestamp(3),
  constraint rent_payment_one_agreement check ((home_lease_id is null) <> (lease_id is null)),
  unique key rent_payment_home_month (home_lease_id, month),
  unique key rent_payment_lease_month (lease_id, month),
  foreign key (home_lease_id) references home_lease (id),
  foreign key (lease_id) references lease (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

create table booking (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  property_id varchar(36) character set ascii collate ascii_bin not null,
  check_in date not null,
  check_out date not null,
  guest_name varchar(200) null check (char_length(guest_name) >= 1),
  guests smallint not null check (guests between 1 and 99),
  source varchar(7) character set ascii collate ascii_bin not null check (source in ('airbnb', 'booking', 'direct')),
  payout_cents integer not null check (payout_cents >= 0),
  tourist_tax_cents integer null check (tourist_tax_cents >= 0),
  currency char(3) character set ascii collate ascii_bin not null default 'EUR'
    check (currency in ('EUR', 'ALL', 'BAM', 'GBP', 'CZK', 'DKK', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'CHF')),
  cancelled_at datetime(3) null,
  name_removed_at datetime(3) null,
  created_at datetime(3) not null default current_timestamp(3),
  constraint booking_dates check (check_out > check_in),
  constraint booking_guest check (guest_name is not null or name_removed_at is not null),
  key booking_property (property_id, check_in),
  foreign key (property_id) references property (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- A fixed cost (HOA, tax, municipal fee, insurance, other).
create table contract (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  property_id varchar(36) character set ascii collate ascii_bin not null,
  extra_id varchar(36) character set ascii collate ascii_bin null,
  kind varchar(13) character set ascii collate ascii_bin not null check (kind in ('hoa', 'tax', 'municipal_fee', 'other', 'insurance')),
  name varchar(100) null check (char_length(name) >= 1),
  company_id varchar(36) character set ascii collate ascii_bin null,
  policy_number varchar(100) null,
  coverage varchar(500) null,
  renewal_date date null,
  start_date date null,
  last_month date null check (dayofmonth(last_month) = 1),
  -- One running insurance per property and per extra (Postgres: a partial unique index).
  running_insurance_key varchar(73) character set ascii collate ascii_bin
    as (case when kind = 'insurance' and last_month is null then concat(property_id, ':', coalesce(extra_id, property_id)) end) virtual,
  created_at datetime(3) not null default current_timestamp(3),
  constraint contract_other_named check (kind <> 'other' or name is not null),
  key contract_property (property_id),
  key contract_company (company_id),
  key contract_extra (extra_id),
  unique key contract_one_running_insurance (running_insurance_key),
  foreign key (property_id) references property (id),
  foreign key (extra_id) references property (id),
  foreign key (company_id) references company (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

create table contract_amount (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  contract_id varchar(36) character set ascii collate ascii_bin not null,
  valid_from date not null check (dayofmonth(valid_from) = 1),
  amount_cents integer not null check (amount_cents > 0),
  frequency varchar(9) character set ascii collate ascii_bin not null check (frequency in ('monthly', 'quarterly', 'yearly')),
  currency char(3) character set ascii collate ascii_bin not null default 'EUR'
    check (currency in ('EUR', 'ALL', 'BAM', 'GBP', 'CZK', 'DKK', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'CHF')),
  created_at datetime(3) not null default current_timestamp(3),
  unique key contract_amount_from (contract_id, valid_from),
  foreign key (contract_id) references contract (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- A one-off cost.
create table expense (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  property_id varchar(36) character set ascii collate ascii_bin not null,
  extra_id varchar(36) character set ascii collate ascii_bin null,
  spent_on date not null,
  description varchar(200) not null check (char_length(description) >= 1),
  amount_cents integer not null check (amount_cents > 0),
  company_id varchar(36) character set ascii collate ascii_bin null,
  currency char(3) character set ascii collate ascii_bin not null default 'EUR'
    check (currency in ('EUR', 'ALL', 'BAM', 'GBP', 'CZK', 'DKK', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'CHF')),
  created_at datetime(3) not null default current_timestamp(3),
  key expense_property (property_id),
  key expense_company (company_id),
  key expense_extra (extra_id),
  foreign key (property_id) references property (id),
  foreign key (extra_id) references property (id),
  foreign key (company_id) references company (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- A utility whose bills the tenant pays (electricity, water …).
create table utility (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  property_id varchar(36) character set ascii collate ascii_bin not null,
  kind varchar(11) character set ascii collate ascii_bin not null
    check (kind in ('electricity', 'water', 'trash', 'internet', 'gas', 'heating', 'other')),
  name varchar(100) null check (char_length(name) >= 1),
  meter_number varchar(100) null,
  last_month date null check (dayofmonth(last_month) = 1),
  created_at datetime(3) not null default current_timestamp(3),
  constraint utility_other_named check (kind <> 'other' or name is not null),
  key utility_property (property_id),
  foreign key (property_id) references property (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- Who supplies a utility or a fixed cost, from when.
create table provider (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  utility_id varchar(36) character set ascii collate ascii_bin null,
  contract_id varchar(36) character set ascii collate ascii_bin null,
  valid_from date not null check (dayofmonth(valid_from) = 1),
  company_id varchar(36) character set ascii collate ascii_bin null,
  customer_number varchar(100) null,
  contract_ends_on date null,
  notice_days smallint null check (notice_days between 0 and 365),
  created_at datetime(3) not null default current_timestamp(3),
  constraint provider_one_owner check ((utility_id is not null) + (contract_id is not null) = 1),
  constraint provider_notice_needs_end check (notice_days is null or contract_ends_on is not null),
  unique key provider_utility_from (utility_id, valid_from),
  unique key provider_contract_from (contract_id, valid_from),
  key provider_company (company_id),
  foreign key (utility_id) references utility (id),
  foreign key (contract_id) references contract (id),
  foreign key (company_id) references company (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

create table tenant_bill (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  utility_id varchar(36) character set ascii collate ascii_bin not null,
  month date not null check (dayofmonth(month) = 1),
  amount_cents integer not null check (amount_cents >= 0),
  currency char(3) character set ascii collate ascii_bin not null default 'EUR'
    check (currency in ('EUR', 'ALL', 'BAM', 'GBP', 'CZK', 'DKK', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'CHF')),
  created_at datetime(3) not null default current_timestamp(3),
  key tenant_bill_utility (utility_id),
  foreign key (utility_id) references utility (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

create table maintenance (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  property_id varchar(36) character set ascii collate ascii_bin not null,
  extra_id varchar(36) character set ascii collate ascii_bin null,
  done_on date not null,
  work varchar(200) not null check (char_length(work) >= 1),
  company_id varchar(36) character set ascii collate ascii_bin null,
  cost_cents integer null check (cost_cents > 0),
  paid_by varchar(6) character set ascii collate ascii_bin not null check (paid_by in ('owners', 'tenant')),
  notes varchar(2000) null,
  currency char(3) character set ascii collate ascii_bin not null default 'EUR'
    check (currency in ('EUR', 'ALL', 'BAM', 'GBP', 'CZK', 'DKK', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'CHF')),
  removed_at datetime(3) null,
  created_at datetime(3) not null default current_timestamp(3),
  key maintenance_property (property_id),
  key maintenance_company (company_id),
  key maintenance_extra (extra_id),
  foreign key (property_id) references property (id),
  foreign key (extra_id) references property (id),
  foreign key (company_id) references company (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- An uploaded file: the property's own (with a category), or one belonging to a cost, a job, a lease, an expense or
-- a utility (no category).
create table document (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  property_id varchar(36) character set ascii collate ascii_bin not null,
  extra_id varchar(36) character set ascii collate ascii_bin null,
  contract_id varchar(36) character set ascii collate ascii_bin null,
  maintenance_id varchar(36) character set ascii collate ascii_bin null,
  lease_id varchar(36) character set ascii collate ascii_bin null,
  expense_id varchar(36) character set ascii collate ascii_bin null,
  utility_id varchar(36) character set ascii collate ascii_bin null,
  category varchar(18) character set ascii collate ascii_bin null check (category in (
    'purchase_contract', 'land_registry', 'energy_certificate', 'floor_plan', 'other', 'home_lease', 'loan'
  )),
  name varchar(200) not null check (char_length(name) >= 1),
  note varchar(200) null,
  path varchar(300) not null,
  size_bytes integer not null check (size_bytes between 1 and 5242880),
  mime_type varchar(15) character set ascii collate ascii_bin not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png')),
  uploaded_by varchar(36) character set ascii collate ascii_bin not null,
  created_at datetime(3) not null default current_timestamp(3),
  constraint document_one_link_check check (
    (contract_id is not null) + (maintenance_id is not null) + (lease_id is not null) + (expense_id is not null)
      + (utility_id is not null) <= 1
  ),
  constraint document_category_needed_check check (
    ((contract_id is not null) + (maintenance_id is not null) + (lease_id is not null) + (expense_id is not null)
      + (utility_id is not null) = 0) = (category is not null)
  ),
  unique key document_path (path),
  key document_property (property_id),
  key document_extra (extra_id),
  key document_contract (contract_id),
  key document_maintenance (maintenance_id),
  key document_lease (lease_id),
  key document_expense (expense_id),
  key document_utility (utility_id),
  foreign key (property_id) references property (id),
  foreign key (extra_id) references property (id),
  foreign key (contract_id) references contract (id),
  foreign key (maintenance_id) references maintenance (id),
  foreign key (lease_id) references lease (id),
  foreign key (expense_id) references expense (id),
  foreign key (utility_id) references utility (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

create table reminder (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  organization_id varchar(36) character set ascii collate ascii_bin not null,
  property_id varchar(36) character set ascii collate ascii_bin null,
  extra_id varchar(36) character set ascii collate ascii_bin null,
  title varchar(200) not null check (char_length(title) >= 1),
  due_on date not null,
  `repeat` varchar(11) character set ascii collate ascii_bin not null default 'none'
    check (`repeat` in ('none', 'monthly', 'quarterly', 'half_yearly', 'yearly')),
  starts_on date not null,
  notes varchar(2000) null,
  done_at datetime(3) null,
  done_by varchar(36) character set ascii collate ascii_bin null,
  repeat_of varchar(36) character set ascii collate ascii_bin null,
  contract_id varchar(36) character set ascii collate ascii_bin null,
  maintenance_id varchar(36) character set ascii collate ascii_bin null,
  provider_id varchar(36) character set ascii collate ascii_bin null,
  created_by varchar(36) character set ascii collate ascii_bin not null,
  created_at datetime(3) not null default current_timestamp(3),
  constraint reminder_done_check check ((done_at is null) = (done_by is null)),
  constraint reminder_starts_check check (starts_on <= due_on),
  constraint reminder_copy_check check (repeat_of is null or (`repeat` = 'none' and done_at is not null)),
  constraint reminder_cost_repeats check (contract_id is null or `repeat` <> 'none'),
  constraint reminder_maintenance_once check (maintenance_id is null or `repeat` = 'none'),
  constraint reminder_provider_once check (provider_id is null or `repeat` = 'none'),
  constraint reminder_one_source check ((contract_id is not null) + (maintenance_id is not null) + (provider_id is not null) <= 1),
  unique key reminder_contract (contract_id),
  unique key reminder_provider (provider_id),
  key reminder_organization (organization_id),
  key reminder_property (property_id),
  key reminder_extra (extra_id),
  key reminder_open_due (done_at, due_on),
  key reminder_repeat_of (repeat_of),
  key reminder_maintenance (maintenance_id),
  foreign key (organization_id) references organization (id),
  foreign key (property_id) references property (id),
  foreign key (extra_id) references property (id),
  foreign key (repeat_of) references reminder (id),
  foreign key (contract_id) references contract (id),
  foreign key (maintenance_id) references maintenance (id),
  foreign key (provider_id) references provider (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

create table invitation (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  -- utf8mb4_bin, so the check below really asks for lower case.
  email varchar(254) character set utf8mb4 collate utf8mb4_bin not null check (email = lower(email) and char_length(email) >= 3),
  name varchar(100) not null default '',
  is_admin boolean not null default false,
  roles json not null default (json_array()),
  token_hash char(64) character set ascii collate ascii_bin not null unique check (char_length(token_hash) = 64),
  invited_by varchar(36) character set ascii collate ascii_bin null,
  created_at datetime(3) not null default current_timestamp(3),
  expires_at datetime(3) not null,
  accepted_at datetime(3) null,
  cancelled_at datetime(3) null,
  constraint invitation_roles check (json_type(roles) = 'ARRAY'),
  foreign key (invited_by) references member (user_id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- A person's calendar link (/cal/<token>.ics) and what it shows.
create table calendar_feed (
  user_id varchar(36) character set ascii collate ascii_bin not null primary key,
  token varchar(100) character set ascii collate ascii_bin not null unique check (char_length(token) >= 40),
  kinds json not null default (json_array('rent', 'reminders', 'leases', 'insurance')),
  skipped_property_ids json not null default (json_array()),
  add_new boolean not null default true,
  choices_saved_at datetime(3) not null default current_timestamp(3),
  last_read_at datetime(3) null,
  created_at datetime(3) not null default current_timestamp(3),
  constraint calendar_feed_kinds check (
    json_type(kinds) = 'ARRAY' and json_contains(json_array('rent', 'reminders', 'leases', 'insurance', 'stays'), kinds)
  ),
  constraint calendar_feed_skipped check (json_type(skipped_property_ids) = 'ARRAY'),
  foreign key (user_id) references member (user_id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- A one-time link an administrator makes so someone can choose a new password.
create table sign_in_link (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  user_id varchar(36) character set ascii collate ascii_bin not null,
  token_hash varchar(100) character set ascii collate ascii_bin not null unique,
  created_by varchar(36) character set ascii collate ascii_bin not null,
  created_at datetime(3) not null default current_timestamp(3),
  expires_at datetime(3) not null,
  used_at datetime(3) null,
  key sign_in_link_user (user_id),
  foreign key (user_id) references member (user_id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

create table backup_log (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  created_by varchar(36) character set ascii collate ascii_bin not null,
  created_at datetime(3) not null default current_timestamp(3),
  key backup_log_created_at (created_at)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- Euro reference rates, one per currency and day.
create table exchange_rate (
  currency char(3) character set ascii collate ascii_bin not null
    check (currency in ('ALL', 'GBP', 'CZK', 'DKK', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'CHF')),
  day date not null,
  per_eur decimal(14, 6) not null check (per_eur > 0),
  source varchar(12) character set ascii collate ascii_bin not null check (source in ('ecb', 'currency-api')),
  created_at datetime(3) not null default current_timestamp(3),
  primary key (currency, day)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- Each currency's newest rate.
create view latest_rate as
  select r.currency, r.day, r.per_eur
  from exchange_rate r
  where r.day = (select max(n.day) from exchange_rate n where n.currency = r.currency);
