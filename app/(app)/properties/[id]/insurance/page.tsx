import { notFound } from "next/navigation";
import { DetailList } from "@/components/details";
import { DocumentList } from "@/components/document-list";
import { DocumentUpload } from "@/components/document-upload";
import { DocumentViewer } from "@/components/document-viewer";
import { EmptyState } from "@/components/empty-state";
import { EndedList } from "@/components/ended-list";
import { ExtraFilter, ExtraNone, ExtraOnly, type ExtraChoices } from "@/components/extra-parts";
import { CalendarIcon, PlusIcon, ShieldIcon } from "@/components/icons";
import { StatusBox } from "@/components/status-box";
import { requireMember } from "@/lib/auth";
import { emptyHowTo } from "@/lib/empty-how-to";
import { companyPick, getCosts, getPropertyCompanyIds, listCompanies, type Contract } from "@/lib/costs";
import { getDocuments, sectionDocuments } from "@/lib/documents";
import { messages } from "@/lib/i18n";
import { formatAmountInput, formatDate, formatMoney, formatMonth, todayIso } from "@/lib/i18n/locale";
import { addMonths, addYear, costChangeMonths, costLastMonths, inForce, removableAmounts, renewalState } from "@/lib/lease-rules";
import { extraTag, forChips, insuranceChoices, typeName, undoableEnd } from "@/lib/extras";
import { getExtraParts, getProperty } from "@/lib/properties";
import { countedSoFar, removalChange } from "@/lib/result";
import { buttonClass, cardClass, cardHeaderClass, secondaryButtonClass, sectionTitleClass, smallButtonClass, tagClass } from "@/lib/ui";
import { correctCostAmount, removeCostAmount } from "../bills/actions";
import { AmountHistory } from "../bills/forms";
import { changePremium, endPolicy, reopenPolicy } from "./actions";
import { EndPolicyDialog, InsuranceDialog, RenewDialog } from "./forms";
import { canEdit } from "@/lib/roles";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.property.tabs.insurance);

// OWNER > Insurance: the running policy's card (premium, renewal, details and its documents, with Renewed when it is
// due and its Edit at the bottom right), then the ended policies, collapsed, kept with their documents. One running
// policy per part of the property (the property itself, and each extra): while a part has none, a card says so ("No
// running insurance for Parking 1") with Add insurance top right; without extras, as one per property. On wide screens the viewer
// on the right shows the document picked, else the first one. Owners change policies in dialogs over the tab, the
// running policy's documents in its Edit (a co-owner in Documents: adds, removes their own); an ended policy's card
// keeps Add documents. An archived property stays as it was. With extras, chips over the policies show those of one
// part (the property, or an extra: lib/extras.ts), each tagged with its extra.
export default async function InsurancePage({ params, searchParams }: PageProps<"/properties/[id]/insurance">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const member = await requireMember();
  const property = await getProperty(id);
  if (!property) notFound();
  const { common, insurance: t, documents: td, costs, property: tprop } = messages(member.locale);
  const open = property.archived_at === null;
  const canChange = open && canEdit(member);
  const [{ contracts }, documents, companies, parts] = await Promise.all([
    getCosts(property.id),
    getDocuments(property.id),
    canChange ? listCompanies() : [],
    getExtraParts(property, tprop.types),
  ]);
  // Its extras (lib/extras.ts): the dialogs' For select, a policy's tag, the chips over the policies.
  const tagOf = (extraId: string | null) => extraTag(parts, extraId, common.extras.extra);
  // Its company pickers: the companies, those already used on this property first (lib/costs.ts companyPick).
  const used = canChange ? await getPropertyCompanyIds(property.id) : new Set<string>();
  const pick = (picked: string | null = null) => companyPick(companies, "bills", used, member, picked, property, "insurance");
  const policies = contracts.filter((c) => c.kind === "insurance");
  const running = policies.filter((p) => p.last_month === null);
  const past = policies.filter((p) => p.last_month !== null).sort((a, b) => (b.last_month ?? "").localeCompare(a.last_month ?? ""));
  // One running policy per part: the property itself (null) and each extra (lib/extras.ts insuranceChoices). A dialog's
  // For offers the parts without one (own: an Edit's policy keeps its own); Add shows while some part has none.
  const runningParts = running.map((p) => p.extra_id ?? null);
  const choices = (own?: string | null) => insuranceChoices(parts, runningParts, own, common.extras.extra);
  const extrasFor = (own?: string | null): ExtraChoices => {
    const c = choices(own);
    return { street: c.property ? property.street : null, options: c.options };
  };
  const free = choices();
  const freeNames = [...(free.property ? [property.street] : []), ...free.options.map(([, name]) => name)];
  const today = todayIso();
  const base = `/properties/${property.id}/insurance`;
  const money = (cents: number) => formatMoney(member.locale, cents, property.currency);
  const date = (d: string) => formatDate(member.locale, d);
  const docsOf = (policyId: string) => documents.filter((d) => d.contract_id === policyId);
  // The viewer: the document picked with ?doc= (one of these policies'), else the first one, the running policy's first.
  const ordered = [...running, ...past].flatMap((p) => docsOf(p.id));
  const selected = ordered.find((d) => d.id === query.doc) ?? ordered[0] ?? null;
  // Added to Remove's question once the policy has counted in results (removing takes it out of past results too).
  const removeWarning = (policy: Contract) => {
    const counted = countedSoFar(policy, today);
    return counted ? common.countedWarning.replace("{amount}", money(counted.cents)).replace("{date}", date(counted.since)) : undefined;
  };
  // Its documents under a heading, to open (they change in Edit); an ended policy's with Add documents right of it.
  const policyDocuments = (policyId: string, heading: "h3" | "h4", canAdd: boolean) => {
    const Heading = heading;
    return (
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Heading className={heading === "h3" ? sectionTitleClass : "font-semibold"}>{t.documents}</Heading>
          {open && canAdd && <DocumentUpload propertyId={property.id} link={{ contractId: policyId }} labels={td} />}
        </div>
        <DocumentList
          documents={docsOf(policyId)}
          locale={member.locale}
          canRemove={() => false}
          labels={td}
          viewHref={(d) => `${base}?doc=${d.id}`}
        />
      </div>
    );
  };

  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <div className="flex flex-col gap-4">
        <ExtraFilter chips={forChips(parts, typeName(tprop.types, property.type), policies.map((p) => p.extra_id), common.extras.extra)}>
          {policies.length > 0 && <ExtraNone extras={policies.map((p) => p.extra_id)} />}
          {freeNames.length > 0 && (
            <section aria-labelledby="insurance" className={cardClass}>
              <div className={cardHeaderClass}>
                <h2 id="insurance" className={sectionTitleClass}>
                  {t.title}
                </h2>
                {canChange && (
                  <InsuranceDialog
                    label={
                      <>
                        <PlusIcon />
                        {t.add}
                      </>
                    }
                    buttonClassName={`${buttonClass} inline-flex shrink-0 items-center gap-2 whitespace-nowrap`}
                    t={t}
                    files={td}
                    propertyId={property.id}
                    initial={{ startDate: today, extraId: free.property ? "" : (free.options[0]?.[0] ?? "") }}
                    companies={pick()}
                    extras={extrasFor()}
                    withPremium
                  />
                )}
              </div>
              <EmptyState text={running.length > 0 ? t.noneFor.replace("{names}", freeNames.join(", ")) : past.length > 0 ? t.noneRunning : t.none} help={await emptyHowTo("insurance")} />
            </section>
          )}
          {running.map((policy) => {
            const premium = inForce(policy.contract_amount, today);
            const renewal = policy.renewal_date && renewalState(policy.renewal_date, today);
            const months = costChangeMonths(policy, today);
            const removable = new Set(removableAmounts(policy.contract_amount).map((a) => a.id));
            // A premium that has counted asks with how much the results so far change once it goes.
            const question = (validFrom: string) => {
              const change = removalChange(policy, validFrom, today);
              const amount = `${change > 0 ? "+" : ""}${money(change)}`;
              return change === 0 ? costs.removeChangeConfirm : `${costs.removeChangeConfirm} ${costs.resultsChange.replace("{amount}", amount)}`;
            };
            const insurer = policy.company?.name ?? t.fields.companyId;
            const tag = tagOf(policy.extra_id);
            return (
              <ExtraOnly key={policy.id} extra={policy.extra_id}>
                <section aria-labelledby={`policy-${policy.id}`} className={cardClass}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                      <h2 id={`policy-${policy.id}`} className={`${sectionTitleClass} break-words`}>
                        {insurer}
                      </h2>
                      {tag && <span className={tagClass}>{tag}</span>}
                    </div>
                    {premium && <p className="text-lg font-semibold tabular-nums">{t.perYear.replace("{amount}", money(premium.amount_cents))}</p>}
                  </div>
                  {/* Renews: cobalt until the renewal date, red once it has passed. Started beside it in grey: a fact. */}
                  {(policy.start_date || (policy.renewal_date && renewal)) && (
                    <div className="flex flex-wrap items-center gap-3">
                      {policy.renewal_date && renewal && (
                        <StatusBox
                          tone={renewal === "expired" ? "alert" : "good"}
                          label={renewal === "expired" ? t.expired : t.renews}
                          value={date(policy.renewal_date)}
                          icon={<ShieldIcon />}
                        />
                      )}
                      {policy.start_date && <StatusBox tone="plain" label={t.started} value={date(policy.start_date)} icon={<CalendarIcon />} />}
                    </div>
                  )}
                  <DetailList
                    rows={[
                      [t.fields.policyNumber, policy.policy_number],
                      [t.fields.coverage, policy.coverage],
                    ]}
                  />
                  {policyDocuments(policy.id, "h3", false)}
                  {/* Its own buttons at the bottom right: Renewed from 30 days before the renewal date (and once late), then
                      Edit, which holds the premiums, End insurance and its documents. */}
                  {canChange && (
                    <div className="flex flex-wrap justify-end gap-2">
                      {policy.renewal_date && renewal && renewal !== "ok" && premium && (
                        <RenewDialog
                          label={t.renewed}
                          buttonClassName={buttonClass}
                          t={t}
                          files={td}
                          propertyId={property.id}
                          policyId={policy.id}
                          subtitle={insurer}
                          hint={t.renewHint.replace("{date}", date(policy.renewal_date)).replace("{month}", formatMonth(member.locale, addMonths(policy.renewal_date, 0)))}
                          initial={{ renewalDate: addYear(policy.renewal_date), amount: formatAmountInput(member.locale, premium.amount_cents) }}
                        />
                      )}
                      <InsuranceDialog
                        label={t.edit}
                        buttonClassName={secondaryButtonClass}
                        t={t}
                        files={td}
                        propertyId={property.id}
                        policy={{ id: policy.id, hasDocuments: docsOf(policy.id).length > 0, removeWarning: removeWarning(policy) }}
                        initial={{
                          companyId: policy.company_id ?? "",
                          policyNumber: policy.policy_number ?? "",
                          coverage: policy.coverage ?? "",
                          startDate: policy.start_date ?? "",
                          renewalDate: policy.renewal_date ?? "",
                          extraId: policy.extra_id ?? "",
                        }}
                        companies={pick(policy.company_id)}
                        extras={extrasFor(policy.extra_id)}
                        documents={sectionDocuments(docsOf(policy.id), member, open)}
                        amounts={
                          <AmountHistory
                            t={costs}
                            labels={{ title: t.premiums, add: t.newPremium, correct: t.correctPremium }}
                            subtitle={insurer}
                            months={months}
                            change={changePremium.bind(null, property.id, policy.id)}
                            changeInitial={{ validFrom: months.find((month) => month > today) ?? months[0] ?? "" }}
                            fixedFrequency="yearly"
                            amountLabel={t.fields.premium}
                            rows={policy.contract_amount.map((a) => ({
                              id: a.id,
                              label: costs.fromMonth.replace("{month}", formatMonth(member.locale, a.valid_from)),
                              value: t.perYear.replace("{amount}", money(a.amount_cents)),
                              initial: { amount: formatAmountInput(member.locale, a.amount_cents) },
                              counted: a.valid_from <= today,
                              correct: correctCostAmount.bind(null, property.id, policy.id, a.id),
                              remove: removable.has(a.id) ? removeCostAmount.bind(null, property.id, policy.id, a.id) : undefined,
                              question: removable.has(a.id) ? question(a.valid_from) : undefined,
                            }))}
                          />
                        }
                        end={
                          <EndPolicyDialog
                            label={t.end}
                            buttonClassName={secondaryButtonClass}
                            subtitle={insurer}
                            t={t}
                            action={endPolicy.bind(null, property.id, policy.id)}
                            months={costLastMonths(policy.contract_amount, today)}
                          />
                        }
                      />
                    </div>
                  )}
                </section>
              </ExtraOnly>
            );
          })}
          {/* Ended policies, latest first, kept as they were with their documents (more can still be added here). */}
          {past.length > 0 && (
            <section aria-label={t.ended.replace("{n}", String(past.length))} className={cardClass}>
              <EndedList label={t.ended.replace("{n}", String(past.length))}>
                <ul className="flex flex-col divide-y divide-rule">
                  {past.map((policy) => {
                    const premium = inForce(policy.contract_amount, policy.last_month ?? today);
                    const tag = tagOf(policy.extra_id);
                    return (
                      <ExtraOnly key={policy.id} extra={policy.extra_id}>
                        <li className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
                          <div className="flex flex-wrap items-baseline justify-between gap-3">
                            <h3 className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
                              <span className="min-w-0 break-words">{policy.company?.name ?? t.fields.companyId}</span>
                              {tag && <span className={tagClass}>{tag}</span>}
                            </h3>
                            {premium && <p className="font-semibold tabular-nums">{t.perYear.replace("{amount}", money(premium.amount_cents))}</p>}
                          </div>
                          <p className="text-sm text-muted">
                            {[policy.last_month && t.paidUpTo.replace("{month}", formatMonth(member.locale, policy.last_month)), policy.policy_number].filter(Boolean).join(" · ")}
                          </p>
                          {/* Undo End insurance (ended by mistake): the latest ended policy of its part, while none runs for that part. */}
                          {canChange && undoableEnd(policies, policy.id) && (
                            <form action={reopenPolicy.bind(null, property.id, policy.id)}>
                              <button type="submit" className={smallButtonClass}>
                                {t.undoEnd}
                              </button>
                            </form>
                          )}
                          {policyDocuments(policy.id, "h4", true)}
                        </li>
                      </ExtraOnly>
                    );
                  })}
                </ul>
              </EndedList>
            </section>
          )}
        </ExtraFilter>
      </div>
      <DocumentViewer document={selected} empty={td.none} labels={td} />
    </div>
  );
}
