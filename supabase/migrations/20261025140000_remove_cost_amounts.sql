-- 25.10.2026: an amount added by mistake to a fixed cost or premium can be removed even after it started (it then
-- changes past results; the app's question says by how much). The first amount still stays: it sets when the cost
-- starts (removing the whole cost removes all its amounts). Rent changes keep their own rules.
drop policy "owners remove future cost changes" on public.contract_amount;
create policy "owners remove cost changes" on public.contract_amount for delete to authenticated
  using ((select public.is_owner()) and valid_from > public.cost_first_month(contract_id));
