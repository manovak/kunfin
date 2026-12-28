-- Two-step sign-in (owner-approved, 28.12.2026): an optional 6-digit code from an authenticator app after the
-- password, with 10 backup codes (Better Auth's two-factor plugin, lib/data/auth.ts). Only adds: nothing that is there
-- changes. Signing in stays as it is for everyone until they turn it on in My account.

-- Whether a login asks for the code after the password (Better Auth's twoFactorEnabled). two_factor_off_by and _at:
-- the administrator who last turned it off for this person and when, shown in their My account until they turn it on
-- again (null when they turned it off themselves). No foreign key: the administrator's login can go later.
alter table auth_user
  add column two_factor_enabled boolean not null default false,
  add column two_factor_off_by varchar(36) character set ascii collate ascii_bin null,
  add column two_factor_off_at datetime(3) null;

-- One row per login that has set it up. secret: the authenticator app's key, encrypted with the sign-in secret
-- (app_setting.auth_secret), never as typed; backup_codes: the 10 codes, encrypted the same way, each removed once
-- used. verified: false while it is being set up (the code from the app not typed yet), so a half-done setup asks
-- nothing at sign-in. failed_verification_count and locked_until: wrong codes at sign-in, 5 lock it for 15 minutes.
create table auth_two_factor (
  id varchar(36) character set ascii collate ascii_bin not null primary key,
  user_id varchar(36) character set ascii collate ascii_bin not null unique,
  secret varchar(255) character set ascii collate ascii_bin not null,
  backup_codes text character set ascii collate ascii_bin not null,
  verified boolean not null default true,
  failed_verification_count int not null default 0,
  locked_until datetime(3) null,
  foreign key (user_id) references auth_user (id)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;
