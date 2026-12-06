import type { ReactNode } from "react";
import type { Member } from "@/lib/auth";
import { companyPick, formatCostAmount, getCosts, getPropertyCompanyIds, listCompanies, type Contract } from "@/lib/costs";
import { getDocuments, sectionDocuments } from "@/lib/documents";
import { extraName } from "@/lib/extras";
import { getExtraHomeLeases, getHomeLease } from "@/lib/housing";
import { messages } from "@/lib/i18n";
import { formatAmountInput, formatDate, formatMoney, formatMonth, todayIso } from "@/lib/i18n/locale";
import { addMonths, costChangeMonths, costEnded, costStartMonths, inForce, removableAmounts } from "@/lib/lease-rules";
import type { Property } from "@/lib/property-values";
import { removalChange } from "@/lib/result";
import { rowClass, smallButtonClass } from "@/lib/ui";
import { DOCUMENT_CATEGORIES, OWNER_COST_KINDS } from "@/lib/validate";
import { changeCostAmount, correctCostAmount, removeCostAmount } from "./[id]/bills/actions";
import { AmountHistory, FixedCostDialog } from "./[id]/bills/forms";
import { AddDocumentsDialog } from "./[id]/documents/document-form";
import { saveHomeLease } from "./[id]/housing/actions";
import { AgreementEdit } from "./[id]/housing/agreement";
import { HomeLeaseDialog } from "./[id]/housing/forms";

// The fixed costs marked with an extra: a rented one's rent, an owned one's fees. They live on the main property, marked
// with extra_id, and show with the extra (its Extras tab and Edit), not on Bills, while it belongs there (28.11.2026).
export const extraCostsOf = (contracts: Contract[], extraId: string) => contracts.filter((c) => c.extra_id === extraId && c.kind !== "insurance");
export const runningCostsOf = (contracts: Contract[], extraId: string, today: string) => extraCostsOf(contracts, extraId).filter((c) => !costEnded(c, today));

// What an extra's Edit shows under its rows (owners; the main property not archived), by extra id: for a rented one its
// Rental agreement (the landlord and since when; Change opens it as on Housing, Add makes one, its landlord the home's
// until changed), Running costs (the costs' names, and Add: a fixed cost for it) and Documents (their names, and Add:
// files for it), then each cost's
// amounts as on Bills (New amount from… while it runs, and each one to correct or remove one added by mistake), an ended
// one last with its last month. The same wherever the Edit opens: the Extras tab, the property's Edit and Settings →
// Properties.
export async function extraEditParts(main: Property, extras: Pick<Property, "id" | "name" | "type" | "ownership">[], member: Member): Promise<Map<string, ReactNode>> {
  if (extras.length === 0 || main.archived_at) return new Map();
  const { costs: t, documents: td, property: tp, housing: th } = messages(member.locale);
  const w = tp.wizard;
  const today = todayIso();
  const [{ contracts }, documents, companies, used, agreements, home] = await Promise.all([
    getCosts(main.id),
    getDocuments(main.id),
    listCompanies(),
    getPropertyCompanyIds(main.id),
    getExtraHomeLeases(main.id),
    getHomeLease(main.id),
  ]);
  const money = (cents: number) => formatMoney(member.locale, cents, main.currency);
  const categories = DOCUMENT_CATEGORIES.map((c): [string, string] => [c, td.categories[c]]);
  const costName = (cost: Contract) => cost.name ?? t.kinds[OWNER_COST_KINDS.find((k) => k === cost.kind) ?? "other"];
  const row = (label: string, value: string, empty: boolean, add: ReactNode) => (
    <li className={`${rowClass} flex items-center justify-between gap-3`}>
      <div className="flex min-w-0 flex-col">
        <span className="text-sm text-muted">{label}</span>
        <span className={`wrap-anywhere ${empty ? "text-muted" : ""}`}>{value}</span>
      </div>
      <div className="shrink-0">{add}</div>
    </li>
  );
  // An amount that has counted asks with how much the results so far change once it goes (as on Bills).
  const question = (cost: Contract, validFrom: string) => {
    const change = removalChange(cost, validFrom, today);
    return change === 0 ? t.removeChangeConfirm : `${t.removeChangeConfirm} ${t.resultsChange.replace("{amount}", `${change > 0 ? "+" : ""}${money(change)}`)}`;
  };
  const amounts = (cost: Contract) => {
    const months = costChangeMonths(cost, today);
    const removable = new Set(removableAmounts(cost.contract_amount).map((a) => a.id));
    return (
      <AmountHistory
        key={cost.id}
        t={t}
        labels={{ title: cost.last_month && costEnded(cost, today) ? `${costName(cost)} · ${t.untilMonth.replace("{month}", formatMonth(member.locale, cost.last_month))}` : costName(cost), add: t.newAmount, correct: t.correctTitle }}
        subtitle={costName(cost)}
        months={months}
        change={changeCostAmount.bind(null, main.id, cost.id)}
        changeInitial={{ validFrom: months.find((month) => month > today) ?? months[0] ?? "", frequency: inForce(cost.contract_amount, today)?.frequency ?? "monthly" }}
        rows={cost.contract_amount.map((a) => ({
          id: a.id,
          label: t.fromMonth.replace("{month}", formatMonth(member.locale, a.valid_from)),
          value: formatCostAmount(member.locale, t, a),
          initial: { amount: formatAmountInput(member.locale, a.amount_cents), frequency: a.frequency },
          counted: a.valid_from <= today,
          correct: correctCostAmount.bind(null, main.id, cost.id, a.id),
          remove: removable.has(a.id) ? removeCostAmount.bind(null, main.id, cost.id, a.id) : undefined,
          question: removable.has(a.id) ? question(cost, a.valid_from) : undefined,
        }))}
      />
    );
  };
  return new Map(
    extras.map((extra) => {
      const name = extraName(extra, tp.types);
      const running = runningCostsOf(contracts, extra.id, today);
      const files = documents.filter((d) => d.extra_id === extra.id);
      const add = { label: w.addMissing, buttonClassName: smallButtonClass };
      const lease = extra.ownership === "rent" ? agreements.find((a) => a.extra_id === extra.id) : undefined;
      const landlord = lease?.landlord_name || home?.landlord_name || "";
      const agreementRow =
        extra.ownership === "rent" &&
        row(
          th.agreement,
          lease ? [lease.landlord_name, th.fromDate.replace("{date}", formatDate(member.locale, lease.start_date))].filter(Boolean).join(" · ") : w.notAdded,
          !lease,
          lease ? (
            <AgreementEdit
              a={{ lease: { ...lease, landlord_name: landlord }, propertyId: main.id, extraId: extra.id, currency: main.currency, member, today, here: "", year: undefined }}
              label={w.change}
              ariaLabel={`${w.change}: ${th.agreement}`}
              buttonClassName={smallButtonClass}
              subtitle={name}
              documents={sectionDocuments(files.filter((d) => d.category === "home_lease"), member, true)}
            />
          ) : (
            <HomeLeaseDialog
              {...add}
              ariaLabel={`${w.addMissing}: ${th.agreement}`}
              t={th}
              files={td}
              propertyId={main.id}
              extraId={extra.id}
              subtitle={name}
              action={saveHomeLease.bind(null, main.id, extra.id)}
              initial={{ startDate: today, landlord }}
              editing={false}
              withRent
              documents={[]}
            />
          ),
        );
      return [
        extra.id,
        <div key={extra.id} className="flex flex-col gap-4">
          <ul className="flex flex-col gap-2">
            {agreementRow}
            {row(
              tp.extras.runningCosts,
              running.map(costName).join(", ") || w.notAdded,
              running.length === 0,
              <FixedCostDialog
                {...add}
                ariaLabel={`${w.addMissing}: ${tp.extras.runningCosts}`}
                t={t}
                files={td}
                propertyId={main.id}
                initial={{ kind: "other", frequency: "monthly", validFrom: addMonths(today, 0), extraId: extra.id }}
                startMonths={costStartMonths(today)}
                companies={companyPick(companies, "bills", used, member, null, main)}
                extras={{ street: null, options: [[extra.id, name]] }}
              />,
            )}
            {row(
              tp.extras.documents,
              files.map((d) => d.name).join(", ") || w.notAdded,
              files.length === 0,
              <AddDocumentsDialog {...add} ariaLabel={`${w.addMissing}: ${tp.extras.documents}`} t={td} propertyId={main.id} categories={categories} extras={{ street: null, options: [[extra.id, name]] }} extra={extra.id} />,
            )}
          </ul>
          {[...running, ...extraCostsOf(contracts, extra.id).filter((c) => !running.includes(c))].map(amounts)}
        </div>,
      ];
    }),
  );
}
