-- A company is added once on Manage (name only). The customer number differs per property, so it lives where
-- it is used: on each fixed cost and on each utility (next to the meter number).
alter table public.contract add column customer_number text check (char_length(customer_number) <= 100);
alter table public.utility add column customer_number text check (char_length(customer_number) <= 100);

-- Keep the numbers typed so far: copy each company's number to the costs and utilities that use it.
update public.contract as c set customer_number = co.customer_number
from public.company as co where c.company_id = co.id and co.customer_number is not null;
update public.utility as u set customer_number = co.customer_number
from public.company as co where u.company_id = co.id and co.customer_number is not null;

alter table public.company drop column customer_number;
