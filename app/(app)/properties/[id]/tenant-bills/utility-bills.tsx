import { isCatalogKind } from "@/lib/supplier-directory";
import { emptyHowTo } from "@/lib/empty-how-to";
import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { CostSummary, type CostTile } from "@/components/cost-summary";
import { DocumentChips } from "@/components/document-list";
import { EmptyState } from "@/components/empty-state";
import { PlusIcon } from "@/components/icons";
import { ProviderHistory } from "@/components/provider-history";
import { YearNav } from "@/components/year-nav";
import { requireMember, type Member } from "@/lib/auth";
import { monthlyAverage, type Amount } from "@/lib/cost-summary";
import { companyPick, getPropertyCompanyIds, getUtilities, listCompanies, utilityLabel, type Utility } from "@/lib/costs";
import { getDocuments, sectionDocuments } from "@/lib/documents";
import { messages } from "@/lib/i18n";
import type { Messages } from "@/lib/i18n/en";
import { formatAmountInput, formatDate, formatMoney, formatMonth, formatShortMonth, monthNames, todayIso } from "@/lib/i18n/locale";
import { billAhead, billMonths, billsTotal, costLastMonths, pickYear, utilityTiles, yearChange } from "@/lib/lease-rules";
import { getFirstYear, getProperty, getPropertyUses, type Property } from "@/lib/properties";
import { providerMonths, providerOn, providerRows, yearProviderLine } from "@/lib/providers";
import { buttonClass, cardClass, smallButtonClass, textLinkClass } from "@/lib/ui";
import { propertyUseOn, utilityPayer } from "@/lib/uses";
import { UTILITY_KINDS } from "@/lib/validate";
import { BillDialog, UtilityDialog } from "./forms";
import { canEdit } from "@/lib/roles";

const order = (kind: string) => UTILITY_KINDS.findIndex((k) => k === kind);

// The utilities shown in a year, by type: each up to the year of its last month tracked (Stop tracking); its bills stay.
export function utilitiesInYear(all: Utility[], year: string) {
  return all.filter((u) => !u.last_month || u.last_month.slice(0, 4) >= year).sort((a, b) => order(a.kind) - order(b.kind));
}

// The cost summary's tiles of the utilities: one per type (lib/lease-rules.ts utilityTiles: two electricity bills in
// one, each Other on its own), each with its year total ("—" without bills) and its change against last year.
export function utilityCostTiles(utilities: Utility[], t: Messages["tenantBills"], year: string, today: string, money: (cents: number) => string): CostTile[] {
  const named = utilities.map((u) => ({ ...u, label: utilityLabel(t, u) }));
  return utilityTiles(named, year, today, (kind) => utilityLabel(t, { kind, name: null })).map((tile) => ({
    key: tile.key,
    label: tile.label,
    amount: tile.total === null ? "—" : money(tile.total),
    cents: tile.total,
    change: tile.change,
  }));
}

// The cost summary shows its tiles only for two or more kinds of cost above 0 that year; else nothing under its total.
export const showTiles = (tiles: CostTile[]) => tiles.filter((tile) => (tile.cents ?? 0) > 0).length >= 2;

// "≈ €59.71 / month": the average per month so far (lib/cost-summary.ts monthlyAverage), or null with nothing to average.
export function averageLine(amounts: Amount[], year: string, today: string, template: string, money: (cents: number) => string) {
  const average = monthlyAverage(amounts, year, today);
  return average === null ? null : template.replace("{amount}", money(average));
}

// Add utility, its dialog over the page (owners): the summary's + Add utility or + Add's item, or an empty card's link.
export async function AddUtility({ property, member, label, buttonClassName }: { property: Property; member: Member; label: ReactNode; buttonClassName: string }) {
  const { tenantBills: t, documents: td } = messages(member.locale);
  const [companies, used] = await Promise.all([listCompanies(), getPropertyCompanyIds(property.id)]);
  return (
    <UtilityDialog
      label={label}
      buttonClassName={buttonClassName}
      t={t}
      files={td}
      propertyId={property.id}
      initial={{ kind: "internet" }}
      companies={companyPick(companies, "bills", used, member, null, property)}
    />
  );
}

// TENANT > Tenant bills, a long-term rental's utilities (the tenant pays; statistics only): the cost summary (Add
// utility and the year, all utilities' total and each type's), then UtilitySections. Any other use has its utilities on
// Bills & utilities (/bills: the owners pay them, with the other costs), so there this tab, and an old Utilities link,
// sends on; a long-term rental's Utilities link sends here (docs/property-uses.md §2). The year shown stays.
export async function UtilityBills({ params, searchParams, tab }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  tab: "tenant-bills" | "utilities";
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const member = await requireMember();
  const [property, uses] = await Promise.all([getProperty(id), getPropertyUses(id)]);
  if (!property) notFound();
  const today = todayIso();
  const keepYear = typeof query.year === "string" ? `?year=${encodeURIComponent(query.year)}` : "";
  if (propertyUseOn(uses, today) !== "long_term") redirect(`/properties/${property.id}/bills${keepYear}`);
  if (tab !== "tenant-bills") redirect(`/properties/${property.id}/tenant-bills${keepYear}`);
  const { common, property: tp, tenantBills: t } = messages(member.locale);
  const all = await getUtilities(property.id);
  // Every year from the one it was bought (lib/properties.ts getFirstYear), so a past year's bills can be added, to the
  // last one a bill can be for ahead (billAhead).
  const { years, year } = pickYear(all.flatMap((u) => u.tenant_bill.map((bill) => bill.month)), today, query.year, await getFirstYear(property, today), billAhead(today).slice(0, 4));
  const base = `/properties/${property.id}/tenant-bills`;
  const utilities = utilitiesInYear(all, year);
  const money = (cents: number) => formatMoney(member.locale, cents, property.currency);
  const canChange = canEdit(member) && property.archived_at === null; // an archived property stays as it was
  const bills = utilities.flatMap((u) => u.tenant_bill);
  const tiles = utilityCostTiles(utilities, t, year, today, money);
  return (
    <div className="flex flex-col gap-4">
      <CostSummary
        title={t.utilities}
        subtitle={{ tenant: t.note, owners: t.ownNote, both: t.mixedNote }[utilityPayer(uses, year)]}
        actions={
          <>
            {canChange && (
              <AddUtility
                property={property}
                member={member}
                label={
                  <>
                    <PlusIcon />
                    {t.addUtility}
                  </>
                }
                buttonClassName={`${buttonClass} inline-flex shrink-0 items-center gap-2 whitespace-nowrap`}
              />
            )}
            <YearNav years={years} year={year} href={base} label={tp.tabs["tenant-bills"]} labels={common} />
          </>
        }
        totalLabel={t.totalYear.replace("{year}", year)}
        total={money(billsTotal(utilities.flatMap((u) => u.tenant_bill.filter((bill) => bill.month.startsWith(year)))) ?? 0)}
        change={yearChange(
          utilities.map((u) => u.tenant_bill),
          year,
          today,
        )}
        vs={common.vsYear.replace("{year}", String(Number(year) - 1))}
        lastYear={null}
        average={averageLine(bills, year, today, common.averagePerMonth, money)}
        tiles={showTiles(tiles) ? tiles : []}
        labels={common}
      />
      <UtilitySections property={property} member={member} year={year} firstYear={years[0]} base={base} />
    </div>
  );
}

// The utilities' bills (under the cost summary, on Tenant bills and Bills & utilities): a section per utility with its
// name and year total, company and numbers, its Edit, and its 12 months, where + adds that month's bill and an amount
// opens its Edit. Owners change utilities and bills in dialogs over the tab; with no utility that year, a small Add
// utility. firstYear: the first year offered (bills can be for its months on); base: the tab, opened on a saved bill's
// year.
export async function UtilitySections({ property, member, year, firstYear, base }: { property: Property; member: Member; year: string; firstYear: string; base: string }) {
  const { tenantBills: t, providers: tpv, documents: td } = messages(member.locale);
  // Each utility's own documents (its contract, a price list): chips under its line, and in its Edit.
  const documents = await getDocuments(property.id);
  const docsOf = (utilityId: string) => documents.filter((d) => d.utility_id === utilityId);
  const today = todayIso();
  const utilities = utilitiesInYear(await getUtilities(property.id), year).map((u) => {
    const bills = u.tenant_bill.filter((bill) => bill.month.startsWith(year));
    return { ...u, label: utilityLabel(t, u), bills, total: billsTotal(bills) };
  });
  const canChange = canEdit(member) && property.archived_at === null; // an archived property stays as it was
  const companies = canChange ? await listCompanies() : [];
  // Its company pickers: the companies, those already used on this property first (lib/costs.ts companyPick).
  const used = canChange ? await getPropertyCompanyIds(property.id) : new Set<string>();
  // kind: the bill's, for a provider's picker (its form has no Kind) to suggest from the country's list.
  const pick = (picked: string | null = null, kind: string | null = null) => companyPick(companies, "bills", used, member, picked, property, isCatalogKind(kind) ? kind : null);
  const allowedMonths = billMonths(today, firstYear);
  const money = (cents: number) => formatMoney(member.locale, cents, property.currency);
  const months = monthNames(member.locale).map((name, i) => ({ name, month: `${year}-${String(i + 1).padStart(2, "0")}-01` }));
  // Who each utility was paid to in the year shown (lib/providers.ts): one name, or both when it changed that year
  // ("HEP Opskrba until Mar · E.ON from Apr"); and the customer number and contract then (at the year's end, today in
  // this year).
  const shortMonth = (iso: string) => formatShortMonth(member.locale, iso);
  const provider = (u: Utility) => yearProviderLine(u.provider, year, (p) => p.company?.name ?? null, (iso) => monthNames(member.locale)[Number(iso.slice(5, 7)) - 1], tpv);
  const inForce = (u: Utility) => providerOn(u.provider, year === today.slice(0, 4) ? today : `${year}-12-31`);
  const customerNumber = (u: Utility) => inForce(u)?.customer_number;
  const contract = (u: Utility) => {
    const endsOn = inForce(u)?.contract_ends_on;
    return endsOn && tpv.contractUntil.replace("{date}", formatDate(member.locale, endsOn));
  };

  if (utilities.length === 0) {
    return (
      <section aria-label={t.utilities} className={cardClass}>
        <EmptyState
          text={t.noBills.replace("{year}", year)}
          help={await emptyHowTo("utility")}
          action={canChange && <AddUtility property={property} member={member} label={t.addUtility} buttonClassName={textLinkClass} />}
        />
      </section>
    );
  }
  return (
    <section aria-label={t.totalYear.replace("{year}", year)} className={cardClass}>
      {utilities.map((u) => (
        <div key={u.id} className="flex flex-col gap-3 border-t border-rule pt-4 first:border-t-0 first:pt-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-semibold break-words">
                {u.label} · <span className="tabular-nums">{u.total === null ? "—" : money(u.total)}</span>
              </h3>
              <p className="text-sm font-normal break-words text-muted">
                {[
                  provider(u),
                  customerNumber(u) && `${t.fields.customerNumber}: ${customerNumber(u)}`,
                  contract(u),
                  u.meter_number && `${t.fields.meterNumber}: ${u.meter_number}`,
                  u.last_month && t.trackedUntil.replace("{month}", formatMonth(member.locale, u.last_month)),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {docsOf(u.id).length > 0 && (
                <div className="mt-2">
                  <DocumentChips documents={docsOf(u.id)} canRemove={() => false} labels={td} preview={td} />
                </div>
              )}
            </div>
            {canChange && (
              <UtilityDialog
                label={t.edit}
                buttonClassName={smallButtonClass}
                t={t}
                files={td}
                documents={sectionDocuments(docsOf(u.id), member, true)}
                propertyId={property.id}
                utility={{
                  id: u.id,
                  name: u.label,
                  hasBills: u.tenant_bill.length > 0,
                  lastMonths: costLastMonths(u.tenant_bill.map((bill) => ({ valid_from: bill.month })), today),
                  lastMonth: u.last_month ?? "",
                }}
                initial={{ kind: u.kind, name: u.name ?? "", meterNumber: u.meter_number ?? "" }}
                companies={pick()}
                providers={
                  <ProviderHistory
                    t={tpv}
                    title={tpv.title}
                    subtitle={u.label}
                    propertyId={property.id}
                    owner={{ utilityId: u.id }}
                    rows={providerRows(u.provider, shortMonth, tpv)}
                    months={providerMonths(u.provider, today, u.last_month)}
                    companies={pick(providerOn(u.provider, today)?.company_id ?? null, u.kind)}
                  />
                }
              />
            )}
          </div>
          {/* All 12 months side by side, so a missing bill shows as a gap. */}
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 2xl:grid-cols-12">
            {months.map(({ name, month }) => {
              const inMonth = u.bills.filter((bill) => bill.month === month);
              return (
                <li key={month} className="flex flex-col items-center rounded-2xl bg-surface-2 px-2 py-1.5 text-center">
                  <span className="text-xs font-medium text-muted">{name}</span>
                  {/* An empty month: owners tap + to add that month's bill (up to 24 months ahead: billMonths); otherwise a dash. */}
                  {inMonth.length === 0 &&
                    (canChange && allowedMonths.includes(month) ? (
                      <BillDialog
                        label={<PlusIcon />}
                        ariaLabel={`${t.addBill}: ${u.label}, ${formatMonth(member.locale, month)}`}
                        buttonClassName="inline-flex min-h-10 items-center rounded-lg px-3 text-muted hover:text-ink *:size-4"
                        title={t.newBillTitle.replace("{utility}", u.label)}
                        t={t}
                        propertyId={property.id}
                        utilityId={u.id}
                        initial={{ month }}
                        months={allowedMonths}
                        tabHref={base}
                      />
                    ) : (
                      <span className="text-sm font-semibold text-muted">—</span>
                    ))}
                  {inMonth.map((bill) =>
                    canChange ? (
                      <BillDialog
                        key={bill.id}
                        label={money(bill.amount_cents)}
                        ariaLabel={`${t.edit}: ${u.label}, ${formatMonth(member.locale, month)}, ${money(bill.amount_cents)}`}
                        buttonClassName="inline-flex min-h-10 items-center rounded-lg px-1 text-sm font-semibold tabular-nums underline-offset-2 hover:underline"
                        title={t.editBillTitle.replace("{utility}", u.label)}
                        t={t}
                        propertyId={property.id}
                        billId={bill.id}
                        initial={{ month: bill.month, amount: formatAmountInput(member.locale, bill.amount_cents) }}
                        months={allowedMonths}
                        tabHref={base}
                      />
                    ) : (
                      <span key={bill.id} className="text-sm font-semibold tabular-nums">
                        {money(bill.amount_cents)}
                      </span>
                    ),
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
