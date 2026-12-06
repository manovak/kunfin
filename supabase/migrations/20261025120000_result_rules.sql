-- Result rules (25.10.2026, v1.2.0): every amount counts in full on its due date.

-- Insurance: the day it started; its yearly premium counts on that day every year. An existing policy gets its
-- renewal's day and month in the year of its first premium (its old "counts from" month, which stays where it is, in
-- contract_amount); without a renewal date, that month's 1st. Owners can correct it in the policy's Edit.
alter table public.contract add column start_date date;

update public.contract c
   set start_date = case
         when c.renewal_date is null then f.first_month
         else make_date(
           extract(year from f.first_month)::int,
           extract(month from c.renewal_date)::int,
           least(
             extract(day from c.renewal_date)::int,
             extract(day from make_date(extract(year from f.first_month)::int, extract(month from c.renewal_date)::int, 1) + interval '1 month' - interval '1 day')::int
           )
         )
       end
  from (select contract_id, min(valid_from) as first_month from public.contract_amount group by contract_id) f
 where f.contract_id = c.id and c.kind = 'insurance';

-- A loan, for a property bought partly with one (all optional, EUR): the owners' own money paid, the loan, its
-- monthly payment (an owner cost every month from the loan's start to its end) and those two dates.
alter table public.property
  add column own_funds_cents integer check (own_funds_cents >= 0),
  add column loan_amount_cents integer check (loan_amount_cents >= 0),
  add column loan_payment_cents integer check (loan_payment_cents >= 0),
  add column loan_start date,
  add column loan_end date,
  add constraint property_loan_dates check (loan_start is null or loan_end is null or loan_end >= loan_start);
