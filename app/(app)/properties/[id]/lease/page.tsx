import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { DialogButton } from "@/components/dialog";
import { EmptyState } from "@/components/empty-state";
import { CalendarIcon, PlusIcon } from "@/components/icons";
import { tenantNames } from "@/lib/attention";
import { emptyHowTo } from "@/lib/empty-how-to";
import { requireMember } from "@/lib/auth";
import { getDocuments, sectionDocuments } from "@/lib/documents";
import { messages } from "@/lib/i18n";
import { daysUntil } from "@/lib/attention";
import { formatDate, formatMoney, plural, todayIso } from "@/lib/i18n/locale";
import { inForce } from "@/lib/lease-rules";
import { getLeases, type Lease } from "@/lib/leases";
import { extraInView, extraName, extrasOf, withExtras } from "@/lib/extras";
import { getProperty, getPropertyUses, listExtras } from "@/lib/properties";
import { buttonClass, cardClass, cardHeaderClass, chipButtonClass, secondaryButtonClass, sectionTitleClass, tagClass } from "@/lib/ui";
import { LeaseDocuments } from "./lease-documents";
import { LeaseDialog } from "./lease-form";
import { LeaseView } from "./lease-view";
import { takesLeases, UseNote } from "./use-note";
import { canEdit } from "@/lib/roles";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.property.tabs.lease);

// TENANT > Lease & rent: the current lease, the future one if already signed, and the previous ones (ended or
// cancelled). "Add new lease" sits top right in the Current lease card (also when there is none), while no future
// lease is signed; with a current lease running until further notice it also asks for that one's last day.
export default async function LeasePage({ params, searchParams }: PageProps<"/properties/[id]/lease">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const member = await requireMember();
  const property = await getProperty(id);
  if (!property) notFound();
  const { lease: t, documents: td, property: tp, common } = messages(member.locale);
  const [{ current, upcoming, previous }, documents, uses, companyExtras] = await Promise.all([
    getLeases(property.id),
    getDocuments(property.id),
    getPropertyUses(property.id),
    listExtras(property.organization_id),
  ]);
  // The extras it has now go with the current and the future lease (the rent stays one amount): "With Parking 1".
  const withNames = withExtras(
    extrasOf(companyExtras, property.id).flatMap((extra) => (extraInView(extra, property.archived_at) ? [extraName(extra, tp.types)] : [])),
    t.withExtras,
  );
  const today = todayIso();
  // Not a long-term rental today, nor one ahead (opened from the Overview's Earlier uses): its leases as they were,
  // nothing new, documents included; a deposit return still waiting can be recorded on its card.
  const open = takesLeases(uses, today);
  const date = (d: string) => formatDate(member.locale, d);
  const archived = property.archived_at !== null;
  const base = `/properties/${property.id}/lease`;
  // In the rent header beside Mark this month received (secondary); the main button of an empty Lease & rent.
  const addLease = (previousEnd: boolean, main = false) =>
    canEdit(member) && !archived && open && upcoming.length === 0 && (
      <LeaseDialog
        label={
          <>
            <PlusIcon />
            {t.add}
          </>
        }
        buttonClassName={`${main ? buttonClass : secondaryButtonClass} inline-flex shrink-0 items-center gap-2 whitespace-nowrap`}
        t={t}
        files={td}
        propertyId={property.id}
        previousEnd={previousEnd}
      />
    );
  // Previous leases (ended or cancelled): a button at the current lease card's bottom left (on an empty Lease & rent,
  // under its message) that opens their list, built as the Dashboard's Show done: one row each, Open to its page.
  const previousLeases = previous.length > 0 && (
    <DialogButton label={t.previous} buttonClassName={secondaryButtonClass} title={t.previous} width="max-w-2xl">
      <ul className="-mx-5 flex flex-col md:-mx-6">
        {previous.map((lease) => {
          const cancelled = lease.cancelled_at !== null;
          return (
            <li key={lease.id} className="flex items-center gap-3.5 border-t border-rule px-5 py-3 first:border-t-0 md:px-6">
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className={`font-semibold break-words ${cancelled ? "text-muted" : ""}`}>{tenantNames(lease)}</span>
                  {cancelled && <span className={tagClass}>{t.cancelledTag}</span>}
                </span>
                <span className="block text-sm font-medium text-muted tabular-nums">
                  {cancelled ? t.wasToStart.replace("{date}", date(lease.start_date)) : `${date(lease.start_date)} – ${lease.end_date ? date(lease.end_date) : "—"}`}
                </span>
              </span>
              <Link href={`${base}/${lease.id}`} className={chipButtonClass}>
                {t.open}
              </Link>
            </li>
          );
        })}
      </ul>
    </DialogButton>
  );
  const card = (lease: Lease, title: string, note?: ReactNode, headerAction?: ReactNode, footerStart?: ReactNode, bare = false) => (
    <LeaseView
      key={lease.id}
      lease={lease}
      title={title}
      note={note}
      headerAction={headerAction}
      footerStart={footerStart}
      bare={bare}
      extras={withNames}
      nextStart={lease === current ? (upcoming[0]?.start_date ?? null) : null}
      currentEndsOn={lease === current ? null : (current?.end_date ?? null)}
      askedYear={query.year}
      common={common}
      locale={member.locale}
      owner={canEdit(member)}
      archived={archived}
      propertyId={property.id}
      today={today}
      t={t}
      documents={<LeaseDocuments propertyId={property.id} leaseId={lease.id} documents={documents} member={member} locale={member.locale} canAdd={false} t={td} />}
      editDocuments={sectionDocuments(documents.filter((d) => d.lease_id === lease.id), member, !archived)}
      files={td}
    />
  );
  // The next lease while one runs: one line under the rent header (who moves in, when, the rent, in how many days)
  // and Review, which opens it in a window (its facts, tenants, documents; Edit and Cancel lease inside). On its start
  // date it becomes the current lease by itself. Without a current lease it is the page itself, as before.
  const next = current ? upcoming[0] : undefined;
  const nextLine = next && (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 rounded-2xl bg-brand-soft px-4 py-3 text-on-brand-soft">
      <span aria-hidden="true" className="shrink-0 *:size-5">
        <CalendarIcon />
      </span>
      <p className="min-w-0 flex-1 tabular-nums">
        {t.next.line
          .replace("{names}", tenantNames(next))
          .replace("{date}", date(next.start_date))
          .replace("{rent}", formatMoney(member.locale, inForce(next.rent_period, next.start_date)?.amount_cents ?? 0, next.currency))
          .replace("{days}", plural(member.locale, daysUntil(next.start_date, today), t.hero.days))}
      </p>
      <DialogButton
        label={t.next.review}
        ariaLabel={t.next.reviewFor.replace("{names}", tenantNames(next))}
        buttonClassName={chipButtonClass}
        title={t.next.title}
        subtitle={`${tenantNames(next)} · ${t.fromDay.replace("{date}", date(next.start_date))}`}
        width="max-w-2xl"
      >
        {card(next, t.future, undefined, undefined, undefined, true)}
      </DialogButton>
    </div>
  );
  // The changeover needs no one: on its start date the future lease is the current one (leases are split by date).
  const changeover = (lease: Lease) => (
    <p className="flex items-start gap-2 rounded-2xl bg-planned-soft px-3.5 py-2.5 text-sm text-on-planned-soft">
      <span aria-hidden="true" className="mt-px shrink-0 *:size-4">
        <CalendarIcon />
      </span>
      <span>{(current ? t.futureNoteAfterCurrent : t.futureNote).replace("{date}", date(lease.start_date))}</span>
    </p>
  );

  return (
    <div className="flex flex-col gap-4">
      <UseNote uses={uses} today={today} locale={member.locale} t={t} names={tp.uses} />
      {current
        ? card(current, t.facts.title, nextLine, addLease(current.end_date === null), previousLeases)
        : (open || previous.length === 0) && upcoming.length === 0 && (
            <section aria-labelledby="current-lease" className={cardClass}>
              <div className={`${cardHeaderClass} flex-wrap`}>
                <h2 id="current-lease" className={sectionTitleClass}>
                  {t.current}
                </h2>
                {addLease(false, true)}
              </div>
              <EmptyState text={previous.length > 0 ? t.noCurrent : t.none} help={await emptyHowTo("lease")} />
              {previousLeases}
            </section>
          )}
      {(current ? upcoming.slice(1) : upcoming).map((lease) => card(lease, t.future, changeover(lease)))}
      {/* Neither a current lease nor its empty card (a home now, its old leases kept): the button on its own. */}
      {!current && !(open || previous.length === 0) && previousLeases}
    </div>
  );
}
