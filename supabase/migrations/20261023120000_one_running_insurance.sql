-- One running insurance per property (23.10.2026). Ending a policy sets its last month: it then moves to Past
-- insurance (with its documents) and makes room for the next one. Until now only the app kept this rule.
create unique index contract_one_running_insurance on public.contract (property_id) where kind = 'insurance' and last_month is null;
