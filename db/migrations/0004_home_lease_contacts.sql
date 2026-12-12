-- A rented home's landlord contacts (Housing, owner-approved 12.12.2026): the people or desks to reach about the home
-- (customer service, a property manager), kept on the agreement itself (no company of their own). Each has a name and,
-- optionally, a phone (international form, as a contractor's contact), an email and a web link (a support page).
create table home_lease_contact (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  home_lease_id varchar(36) character set ascii collate ascii_bin not null,
  name varchar(200) not null check (char_length(name) >= 1),
  phone varchar(16) character set ascii collate ascii_bin null check (phone regexp '^[+][1-9][0-9]{6,14}$'),
  email varchar(254) null check (email regexp '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'),
  website varchar(300) null check (website regexp '^https?://[^[:space:]]+$'),
  created_at datetime(3) not null default current_timestamp(3),
  key home_lease_contact_lease (home_lease_id),
  foreign key (home_lease_id) references home_lease (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;
