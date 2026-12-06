-- Sign-in (Better Auth, lib/data/auth.ts): who can sign in, their password, where they are signed in. Better Auth's
-- four tables with kunfin's names (auth_*, snake_case); its field names are mapped in lib/data/auth.ts.
-- Personal data here is in the register (CONSTRAINTS.md): auth_user.name and email, auth_session.user_agent (the
-- device, shown under Where you're signed in), auth_account.password (a hash, never the password). IP addresses are
-- not kept: auth_session.ip_address exists because Better Auth writes it, and kunfin always leaves it empty.

create table auth_user (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  name varchar(100) not null,
  -- utf8mb4_bin, so the check below really asks for lower case (as invitation.email).
  email varchar(254) character set utf8mb4 collate utf8mb4_bin not null unique check (email = lower(email) and char_length(email) >= 3),
  email_verified boolean not null default false,
  image varchar(300) null,
  created_at datetime(3) not null default current_timestamp(3),
  updated_at datetime(3) not null default current_timestamp(3)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- One signed-in device. token: the cookie's secret part; expires_at moves on as the device is used (30 days).
create table auth_session (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  user_id varchar(36) character set ascii collate ascii_bin not null,
  token varchar(255) character set ascii collate ascii_bin not null unique,
  expires_at datetime(3) not null,
  -- Always empty (Better Auth writes '' with IP tracking off): the check keeps any address out.
  ip_address varchar(45) null check (ip_address is null or ip_address = ''),
  user_agent varchar(500) null,
  created_at datetime(3) not null default current_timestamp(3),
  updated_at datetime(3) not null default current_timestamp(3),
  key auth_session_user (user_id),
  foreign key (user_id) references auth_user (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- How someone signs in: provider_id 'credential' with the password's hash (kunfin has no other way).
create table auth_account (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  user_id varchar(36) character set ascii collate ascii_bin not null,
  account_id varchar(255) not null,
  provider_id varchar(50) character set ascii collate ascii_bin not null,
  password varchar(255) null,
  access_token text null,
  refresh_token text null,
  id_token text null,
  access_token_expires_at datetime(3) null,
  refresh_token_expires_at datetime(3) null,
  scope varchar(500) null,
  created_at datetime(3) not null default current_timestamp(3),
  updated_at datetime(3) not null default current_timestamp(3),
  key auth_account_user (user_id),
  foreign key (user_id) references auth_user (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- Better Auth's short-lived codes (kunfin's own links use invitation and sign_in_link instead).
create table auth_verification (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  identifier varchar(255) not null,
  value varchar(1000) not null,
  expires_at datetime(3) not null,
  created_at datetime(3) not null default current_timestamp(3),
  updated_at datetime(3) not null default current_timestamp(3),
  key auth_verification_identifier (identifier)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- The app's own settings that are made, not typed: auth_secret (signs the sign-in cookies), made once on first start.
create table app_setting (
  name varchar(60) character set ascii collate ascii_bin not null primary key,
  value varchar(500) character set ascii collate ascii_bin not null,
  created_at datetime(3) not null default current_timestamp(3)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- member.user_id has no foreign key to auth_user: a person restored from a backup is a member before they have a
-- login (they get one when invited again with the same email), and only someone with both can sign in.
