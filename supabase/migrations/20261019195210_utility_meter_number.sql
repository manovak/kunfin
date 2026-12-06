-- A utility keeps its meter number, not a customer number (that one belongs to the company on Manage).
-- Renaming keeps anything already typed in, and its length check.
alter table public.utility rename column customer_number to meter_number;
