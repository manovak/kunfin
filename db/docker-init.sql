-- Run once by docker-compose.yml's MariaDB when its volume is new: the tests' own database, next to kunfin's.
create database if not exists kunfin_test character set utf8mb4 collate utf8mb4_unicode_ci;
grant all on kunfin_test.* to 'kunfin'@'%';
