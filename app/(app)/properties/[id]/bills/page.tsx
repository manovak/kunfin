import { isCatalogKind } from "@/lib/supplier-directory";
import { emptyHowTo } from "@/lib/empty-how-to";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { AddMenu } from "@/components/add-menu";
import { CostSummary, type CostTile } from "@/components/cost-summary";
import { DocumentChips } from "@/components/document-list";
import { EmptyState } from "@/components/empty-state";
import { EndedList } from "@/components/ended-list";
import { ExtraFilter, ExtraNone, ExtraOnly, type ExtraChoices } from "@/components/extra-parts";
import { ItemRow, ItemTitle } from "@/components/item-row";
import { ProviderHistory } from "@/components/provider-history";
import { YearNav } from "@/components/year-nav";
import { requireMember, type Member } from "@/lib/auth";
import { costChanges } from "@/lib/cost-summary";
import type { CompanyPick } from "@/lib/companies";
import { companyPick, formatCostAmount, getCosts, getPropertyCompanyIds, getUtilities, listCompanies, type Contract } from "@/lib/costs";
import { getDocuments, sectionDocuments, type DocumentRow } from "@/lib/documents";
import { messages } from "@/lib/i18n";
import type { Messages } from "@/lib/i18n/en";
import { formatAmountInput, formatDate, formatMoney, formatMonth, formatShortMonth, monthNames, todayIso, type Locale } from "@/lib/i18n/locale";
import { addMonths, billAhead, costChangeMonths, costEnded, costEndsOn, costLastMonths, costStartMonths, fixedTotals, inForce, pickYear, removableAmounts, sameDayIn } from "@/lib/lease-rules";
import { extraTag, forChips, forOptions, typeName } from "@/lib/extras";
import { getExtraParts, getFirstYear, getProperty, getPropertyUses } from "@/lib/properties";
import { currentProviderLine, providerMonths, providerOn, providerRows } from "@/lib/providers";
import { getCostReminders } from "@/lib/reminders";
import { countedSoFar, dueItems, removalChange } from "@/lib/result";
import { cardClass, cardHeaderClass, menuItemClass, sectionTitleClass, smallButtonClass, textLinkClass } from "@/lib/ui";
import { propertyUseOn, utilityPayer } from "@/lib/uses";
import { OWNER_COST_KINDS, REPEATS } from "@/lib/validate";
import { AddUtility, averageLine, showTiles, UtilitySections, utilitiesInYear, utilityCostTiles } from "../tenant-bills/utility-bills";
import { changeCostAmount, correctCostAmount, removeCostAmount } from "./actions";
import { AmountHistory, ExpenseDialog, FixedCostDialog } from "./forms";
import { canEdit } from "@/lib/roles";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.property.tabs.bills);

// What the Edit dialogs need; null when nothing can change (a co-owner, or an archived property).
type Changes = { propertyId: string; pick: (picked?: string | null, kind?: string | null) => CompanyPick } | null;

// One fixed cost: its name and amount today (an ended one's last), its type and who it is paid to today (and the next
// one, when a change is ahead), then since when (until when) and its reminder. Its Edit holds its amounts and its Paid
// to (providers over time) too: "New amount from…", "New provider from…" and each one, to correct. tp: their texts.
// reminder: the cost's own reminder (when it is next due and how it repeats), if it has one; every: "every month" etc.
// countedWarning: the sentence added to Remove's question once the cost has counted in results. documents: its own, as
// chips under its line (they open over the page) and in its Edit's Documents; a co-owner, who has no Edit, gets
// Documents there instead (open: the property isn't archived). td: the documents' texts. tag: its extra's name, when
// it is marked with one; extras: its Edit's For select.
function FixedCost({ cost, t, tp, td, documents, member, open, locale, currency, today, changes, reminder, every, countedWarning, tag, extras }: {
  cost: Contract;
  t: Messages["costs"];
  tp: Messages["providers"];
  td: Messages["documents"];
  documents: DocumentRow[];
  member: Member;
  open: boolean;
  locale: Locale;
  today: string;
  changes: Changes;
  reminder?: { due_on: string; repeat: string };
  every: Messages["reminders"]["every"];
  countedWarning: string;
  currency: string; // the property's, for Remove's question
  tag: string | null;
  extras: ExtraChoices;
}) {
  const counted = countedSoFar(cost, today);
  const kind = OWNER_COST_KINDS.find((k) => k === cost.kind);
  const kindLabel = kind ? t.kinds[kind] : cost.kind;
  const name = cost.name ?? kindLabel;
  const endsOn = costEndsOn(cost.last_month);
  const shown = inForce(cost.contract_amount, endsOn && endsOn < today ? endsOn : today);
  const first = cost.contract_amount[0];
  const repeat = reminder && REPEATS.find((r) => r === reminder.repeat);
  // Shown while it still comes: a cost that has ended no longer reminds (its Edit keeps it, for a cost that runs on again).
  const reminding = reminder && !(endsOn && reminder.due_on > endsOn);
  const when = [
    first && t.fromMonth.replace("{month}", formatMonth(locale, first.valid_from)),
    cost.last_month && t.untilMonth.replace("{month}", formatMonth(locale, cost.last_month)),
    reminding && t.reminder.next.replace("{date}", formatDate(locale, reminder.due_on)).replace("{every}", repeat ? every[repeat] : ""),
  ];
  const shortMonth = (iso: string) => formatShortMonth(locale, iso);
  const paidTo = currentProviderLine(cost.provider, today, (p) => p.company?.name ?? null, shortMonth, tp.from);
  const contractEnds = providerOn(cost.provider, today)?.contract_ends_on;
  const contract = contractEnds && tp.contractUntil.replace("{date}", formatDate(locale, contractEnds));
  const details = [cost.name ? kindLabel : null, paidTo, contract].filter(Boolean).join(" · ");
  const months = costChangeMonths(cost, today);
  const removable = new Set(removableAmounts(cost.contract_amount).map((a) => a.id));
  // An amount that has counted asks with how much the results so far change once it goes.
  const question = (validFrom: string) => {
    const change = removalChange(cost, validFrom, today);
    const amount = `${change > 0 ? "+" : ""}${formatMoney(locale, change, currency)}`;
    return change === 0 ? t.removeChangeConfirm : `${t.removeChangeConfirm} ${t.resultsChange.replace("{amount}", amount)}`;
  };
  return (
    <ItemRow
      lines={
        <>
          <ItemTitle text={name} tag={tag} />
          {details && <p className="text-sm break-words text-muted">{details}</p>}
          {documents.length > 0 && <DocumentChips documents={documents} canRemove={() => false} labels={td} preview={td} />}
          <p className="text-sm text-muted">{when.filter(Boolean).join(" · ")}</p>
        </>
      }
      amount={shown && <p className="font-semibold tabular-nums">{formatCostAmount(locale, t, shown)}</p>}
      edit={
        (changes && (
          <FixedCostDialog
            label={t.edit}
            buttonClassName={smallButtonClass}
            t={t}
            propertyId={changes.propertyId}
            contractId={cost.id}
            initial={{
              kind: cost.kind,
              name: cost.name ?? "",
              lastMonth: cost.last_month ?? "",
              remind: reminder ? "on" : "",
              remindOn: reminder?.due_on ?? "",
              extraId: cost.extra_id ?? "",
            }}
            extras={extras}
            amounts={
              <AmountHistory
                t={t}
                labels={{ title: t.history, add: t.newAmount, correct: t.correctTitle }}
                subtitle={name}
                months={months}
                change={changeCostAmount.bind(null, changes.propertyId, cost.id)}
                changeInitial={{ validFrom: months.find((month) => month > today) ?? months[0] ?? "", frequency: shown?.frequency ?? "monthly" }}
                rows={cost.contract_amount.map((a) => ({
                  id: a.id,
                  label: t.fromMonth.replace("{month}", formatMonth(locale, a.valid_from)),
                  value: formatCostAmount(locale, t, a),
                  initial: { amount: formatAmountInput(locale, a.amount_cents), frequency: a.frequency },
                  counted: a.valid_from <= today,
                  correct: correctCostAmount.bind(null, changes.propertyId, cost.id, a.id),
                  remove: removable.has(a.id) ? removeCostAmount.bind(null, changes.propertyId, cost.id, a.id) : undefined,
                  question: removable.has(a.id) ? question(a.valid_from) : undefined,
                }))}
              />
            }
            providers={
              <ProviderHistory
                t={tp}
                title={tp.paidTo}
                subtitle={name}
                propertyId={changes.propertyId}
                owner={{ contractId: cost.id }}
                rows={providerRows(cost.provider, shortMonth, tp)}
                months={providerMonths(cost.provider, today, cost.last_month)}
                companies={changes.pick(providerOn(cost.provider, today)?.company_id ?? null, cost.kind)}
              />
            }
            lastMonths={costLastMonths(cost.contract_amount, today)}
            files={td}
            documents={sectionDocuments(documents, member, open)}
            companies={changes.pick()}
            removeWarning={counted ? countedWarning.replace("{amount}", formatMoney(locale, counted.cents, currency)).replace("{date}", formatDate(locale, counted.since)) : undefined}
          />
        ))
      }
    />
  );
}

// OWNER > Bills: the cost summary on top (components/cost-summary.tsx: + Add and the year, the year's total and a tile
// per cost), then the owners' fixed costs and one-off costs, each card with its total. Fixed costs show today's amounts
// (ended ones collapsed at the foot); one-off costs the year shown, newest first, with their receipts; an empty card has
// a small Add. Owners add and change them in dialogs over the tab; an archived property stays as it was.
// In any use but a long-term rental it is Bills & utilities (the owners pay the utilities too; lib/uses.ts tabsFor):
// the summary has the utilities too (+ Add's Utility, a tile per type), and their bills (UtilitySections) come next.
// With extras, chips over the two cards show the costs of one part (the property, or an extra: lib/extras.ts), each
// tagged with its extra; the summary and the cards' totals stay the property's. The fixed costs of an extra it has now
// are on its Extras tab instead (28.11.2026); one-off costs stay here.
export default async function BillsPage({ params, searchParams }: PageProps<"/properties/[id]/bills">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const member = await requireMember();
  const property = await getProperty(id);
  if (!property) notFound();
  const { common, costs: t, reminders, documents: td, providers: tp, property: tprop, tenantBills: tb } = messages(member.locale);
  const canChange = canEdit(member) && property.archived_at === null;
  const [costs, companies, costReminders, documents, uses, parts] = await Promise.all([
    getCosts(property.id),
    canChange ? listCompanies() : [],
    getCostReminders(property.id),
    getDocuments(property.id),
    getPropertyUses(property.id),
    getExtraParts(property, tprop.types),
  ]);
  // Insurance has its own tab, and the costs of an extra it has now show with that extra (the Extras tab and the extra's
  // Edit: extra-costs.tsx), so a fixed cost's For offers no such extra here.
  const onExtras = new Set(parts.current.map(([id]) => id));
  const contracts = costs.contracts.filter((c) => c.kind !== "insurance" && !(c.extra_id && onExtras.has(c.extra_id)));
  const { expenses } = costs;
  const today = todayIso();
  // Its company pickers: the companies, those already used on this property first (lib/costs.ts companyPick).
  const used = canChange ? await getPropertyCompanyIds(property.id) : new Set<string>();
  // kind: the bill's, for a provider's picker (its form has no Kind) to suggest from the country's list.
  const pick = (picked: string | null = null, kind: string | null = null) => companyPick(companies, "bills", used, member, picked, property, isCatalogKind(kind) ? kind : null);
  const changes: Changes = canChange ? { propertyId: property.id, pick } : null;
  // Its extras (lib/extras.ts): each dialog's For select, each row's tag, the chips over the two cards.
  const tagOf = (extraId: string | null) => extraTag(parts, extraId, common.extras.extra);
  const extrasFor = (extraId: string | null): ExtraChoices => ({ street: property.street, options: forOptions(parts, extraId, common.extras.extra) });
  const fixedFor = (extraId: string | null): ExtraChoices => ({ street: property.street, options: forOptions(parts, extraId, common.extras.extra).filter(([id]) => !onExtras.has(id)) });
  const base = `/properties/${property.id}/bills`;
  const money = (cents: number) => formatMoney(member.locale, cents, property.currency);
  const running = contracts.filter((c) => !costEnded(c, today));
  const ended = contracts.filter((c) => costEnded(c, today));
  const totals = fixedTotals(running, today);
  const receiptsOf = (expenseId: string) => documents.filter((d) => d.expense_id === expenseId);
  const chips = (receipts: DocumentRow[]) => <DocumentChips documents={receipts} canRemove={() => false} labels={td} />;
  const fixedCost = (cost: Contract) => (
    <ExtraOnly key={cost.id} extra={cost.extra_id}>
      <FixedCost
        cost={cost}
        t={t}
        tp={tp}
        td={td}
        documents={documents.filter((d) => d.contract_id === cost.id)}
        member={member}
        open={property.archived_at === null}
        locale={member.locale}
        today={today}
        changes={changes}
        reminder={costReminders.get(cost.id)}
        every={reminders.every}
        countedWarning={common.countedWarning}
        currency={property.currency}
        tag={tagOf(cost.extra_id)}
        extras={fixedFor(cost.extra_id)}
      />
    </ExtraOnly>
  );

  // One-off costs (and on Bills & utilities the utilities' bills) one year at a time, this year first.
  // Bills & utilities also offers the years ahead its bills can be for (billAhead).
  const merged = propertyUseOn(uses, today) !== "long_term";
  const utilities = merged ? await getUtilities(property.id) : [];
  const { years, year } = pickYear(
    [...expenses.map((e) => e.spent_on), ...utilities.flatMap((u) => u.tenant_bill.map((bill) => bill.month))],
    today,
    query.year,
    await getFirstYear(property, today),
    merged ? billAhead(today).slice(0, 4) : undefined,
  );
  const shown = expenses.filter((e) => e.spent_on.startsWith(year));
  const yearTotal = shown.reduce((sum, e) => sum + e.amount_cents, 0);
  // The cost summary: the owners' utility bills (not a long-term rental's months: the tenant paid those, so tiles and
  // total leave them out), each type a tile; the fixed costs as due over the whole year (lib/result.ts), and the one-off
  // costs, each a tile when above 0; their total. The changes against last year, last year's part and the average:
  // lib/cost-summary.ts. A long-term rental's Bills (its two cards below show their totals), or a year with fewer than
  // two kinds of cost, has nothing under the total.
  const sum = (cents: number[]) => cents.reduce((a, b) => a + b, 0);
  const ownBills = utilities.map((u) => u.tenant_bill.filter((bill) => propertyUseOn(uses, bill.month) !== "long_term"));
  const ownUtilities = utilitiesInYear(utilities, year).map((u) => ({ ...u, tenant_bill: u.tenant_bill.filter((bill) => propertyUseOn(uses, bill.month) !== "long_term") }));
  const utilityCosts = sum(ownUtilities.flatMap((u) => u.tenant_bill.filter((bill) => bill.month.startsWith(year)).map((bill) => bill.amount_cents)));
  const previous = String(Number(year) - 1);
  const due = dueItems({ leases: [], costs: contracts, expenses: [] }, `${previous}-01-01`, `${year}-12-31`).filter((item) => item.type === "cost");
  const fixed = due.map((item) => ({ month: item.date, amount_cents: item.cents }));
  const fixedCosts = sum(due.filter((item) => item.date.startsWith(year)).map((item) => item.cents));
  const oneOff = expenses.map((e) => ({ month: e.spent_on, amount_cents: e.amount_cents }));
  const compared = costChanges({ utilities: ownBills, fixed, oneOff }, year, today);
  const amounts = [...ownBills.flat(), ...fixed, ...oneOff];
  const tiles: CostTile[] = [
    ...utilityCostTiles(ownUtilities, tb, year, today, money),
    ...(fixedCosts > 0 ? [{ key: "fixed", label: t.fixed, amount: money(fixedCosts), cents: fixedCosts, change: compared.fixed }] : []),
    ...(yearTotal > 0 ? [{ key: "one-off", label: t.oneOff, amount: money(yearTotal), cents: yearTotal, change: compared.oneOff }] : []),
  ];
  const partial = compared.lastYear.kind === "partial" ? compared.lastYear : null;
  const lastYearNote =
    partial && common.lastYearFrom.replace("{year}", previous).replace("{amount}", money(partial.cents)).replace("{month}", monthNames(member.locale)[Number(partial.from.slice(5, 7)) - 1]);
  const subtitle = !merged ? t.rentalNote : { owners: t.utilitiesYours, both: t.utilitiesMixed, tenant: t.utilitiesTenant }[utilityPayer(uses, year)];
  // What + Add adds (owners): a utility (Bills & utilities), a fixed cost, a one-off cost (on the year shown); each
  // also an empty card's small link.
  const addFixed = (label: ReactNode, buttonClassName: string) => (
    <FixedCostDialog
      files={td}
      label={label}
      buttonClassName={buttonClassName}
      t={t}
      propertyId={property.id}
      initial={{ kind: "hoa", frequency: "monthly", validFrom: addMonths(today, 0) }}
      startMonths={costStartMonths(today)}
      companies={pick()}
      extras={fixedFor(null)}
    />
  );
  const addOneOff = (label: ReactNode, buttonClassName: string) => (
    <ExpenseDialog label={label} buttonClassName={buttonClassName} t={t} files={td} propertyId={property.id} initial={{ spentOn: sameDayIn(today, year) }} companies={pick()} extras={extrasFor(null)} />
  );
  const summary = (
    <CostSummary
      title={t.yearCosts.replace("{year}", year)}
      subtitle={subtitle}
      actions={
        <>
          {changes && (
            <AddMenu label={t.add}>
              {merged && <AddUtility property={property} member={member} label={t.addMenu.utility} buttonClassName={menuItemClass} />}
              {addFixed(t.addMenu.fixed, menuItemClass)}
              {addOneOff(t.addMenu.oneOff, menuItemClass)}
            </AddMenu>
          )}
          <YearNav years={years} year={year} href={base} label={merged ? tprop.tabs.billsUtilities : tprop.tabs.bills} labels={common} />
        </>
      }
      totalLabel={t.totalYear.replace("{year}", year)}
      total={money(utilityCosts + fixedCosts + yearTotal)}
      change={compared.total}
      vs={common.vsYear.replace("{year}", previous)}
      lastYear={lastYearNote || null}
      average={averageLine(amounts, year, today, common.averagePerMonth, money)}
      tiles={merged && showTiles(tiles) ? tiles : []}
      labels={common}
    />
  );

  const cards = (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <section aria-labelledby="fixed-costs" className={cardClass}>
        <div className={cardHeaderClass}>
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 id="fixed-costs" className={sectionTitleClass}>
              {t.fixed}
            </h2>
            {/* Left out when the summary above already says it: fixed costs are the year's only costs. */}
            {totals.year > 0 && totals.year !== utilityCosts + fixedCosts + yearTotal && <p className="text-sm text-muted tabular-nums">{t.fixedTotal.replace("{month}", money(totals.month)).replace("{year}", money(totals.year))}</p>}
          </div>
        </div>
        {running.length === 0 && <EmptyState text={t.noFixed} help={await emptyHowTo("fixedCost")} action={changes && addFixed(t.addFixed, textLinkClass)} />}
        {running.length > 0 && <ul className="flex flex-col gap-2">{running.map(fixedCost)}</ul>}
        {running.length > 0 && <ExtraNone extras={running.map((c) => c.extra_id)} />}
        {ended.length > 0 && (
          <EndedList label={t.ended.replace("{n}", String(ended.length))}>
            <ul className="flex flex-col gap-2">{ended.map(fixedCost)}</ul>
          </EndedList>
        )}
      </section>

      <section aria-labelledby="one-off-costs" className={cardClass}>
        {/* The year shown and + Add are the cost summary's. */}
        <div className={cardHeaderClass}>
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 id="one-off-costs" className={sectionTitleClass}>
              {t.oneOff}
            </h2>
            {shown.length > 0 && <p className="text-sm text-muted tabular-nums">{t.oneOffTotal.replace("{amount}", money(yearTotal)).replace("{year}", year)}</p>}
          </div>
        </div>
        {shown.length === 0 && <EmptyState text={t.noOneOff.replace("{year}", year)} help={await emptyHowTo("oneOff")} action={changes && addOneOff(t.addOneOff, textLinkClass)} />}
        {shown.length > 0 && (
          <ul className="flex flex-col gap-2">
            {shown.map((expense) => {
              const receipts = receiptsOf(expense.id);
              return (
                <ExtraOnly key={expense.id} extra={expense.extra_id}>
                  <ItemRow
                    lines={
                      <>
                        <ItemTitle text={expense.description} tag={tagOf(expense.extra_id)} />
                        <p className="text-sm text-muted">{[formatDate(member.locale, expense.spent_on), expense.company?.name].filter(Boolean).join(" · ")}</p>
                        {receipts.length > 0 && <div className="pt-1">{chips(receipts)}</div>}
                      </>
                    }
                    amount={<p className="font-semibold tabular-nums">{formatMoney(member.locale, expense.amount_cents, expense.currency)}</p>}
                    edit={
                      changes && (
                        <ExpenseDialog
                          label={t.edit}
                          buttonClassName={smallButtonClass}
                          t={t}
                          files={td}
                          propertyId={property.id}
                          expenseId={expense.id}
                          initial={{
                            spentOn: expense.spent_on,
                            description: expense.description,
                            amount: formatAmountInput(member.locale, expense.amount_cents),
                            companyId: expense.company_id ?? "",
                            extraId: expense.extra_id ?? "",
                          }}
                          companies={pick(expense.company_id)}
                          extras={extrasFor(expense.extra_id)}
                          receipts={sectionDocuments(receipts, member, true)}
                          hasReceipts={receipts.length > 0}
                        />
                      )
                    }
                  />
                </ExtraOnly>
              );
            })}
          </ul>
        )}
        {shown.length > 0 && <ExtraNone extras={shown.map((e) => e.extra_id)} />}
      </section>
    </div>
  );
  return (
    <div className="flex flex-col gap-4">
      {summary}
      {merged && <UtilitySections property={property} member={member} year={year} firstYear={years[0]} base={base} />}
      {/* The chips filter the two cards' rows; the totals above stay the property's, extras included. */}
      <ExtraFilter chips={forChips(parts, typeName(tprop.types, property.type), [...contracts, ...expenses].map((c) => c.extra_id), common.extras.extra)}>{cards}</ExtraFilter>
    </div>
  );
}
