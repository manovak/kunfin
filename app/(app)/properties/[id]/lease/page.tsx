import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { EmptyState } from "@/components/empty-state";
import { CalendarIcon, ChevronRightIcon, PlusIcon } from "@/components/icons";
import { tenantNames } from "@/lib/attention";
import { emptyHowTo } from "@/lib/empty-how-to";
import { requireMember } from "@/lib/auth";
import { getDocuments, sectionDocuments } from "@/lib/documents";
import { messages } from "@/lib/i18n";
import { formatDate, todayIso } from "@/lib/i18n/locale";
import { getLeases, type Lease } from "@/lib/leases";
import { extraInView, extraName, extrasOf, withExtras } from "@/lib/extras";
import { getProperty, getPropertyUses, listExtras } from "@/lib/properties";
import { buttonClass, cardClass, cardHeaderClass, sectionTitleClass, tagClass } from "@/lib/ui";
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
  const addLease = (previousEnd: boolean) =>
    canEdit(member) && !archived && open && upcoming.length === 0 && (
      <LeaseDialog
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
        previousEnd={previousEnd}
      />
    );
  const card = (lease: Lease, title: string, note?: ReactNode, headerAction?: ReactNode) => (
    <LeaseView
      key={lease.id}
      lease={lease}
      title={title}
      note={note}
      headerAction={headerAction}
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
        ? card(current, t.current, undefined, addLease(current.end_date === null))
        : (open || previous.length === 0) && upcoming.length === 0 && (
            <section aria-labelledby="current-lease" className={cardClass}>
              <div className={`${cardHeaderClass} flex-wrap`}>
                <h2 id="current-lease" className={sectionTitleClass}>
                  {t.current}
                </h2>
                {addLease(false)}
              </div>
              <EmptyState text={previous.length > 0 ? t.noCurrent : t.none} help={await emptyHowTo("lease")} />
            </section>
          )}
      {upcoming.map((lease) => card(lease, t.future, changeover(lease)))}
      {previous.length > 0 && (
        <section aria-labelledby="previous-leases" className={cardClass}>
          <h2 id="previous-leases" className={sectionTitleClass}>
            {t.previous}
          </h2>
          <div className="flex flex-col">
            <div aria-hidden="true" className="hidden grid-cols-12 gap-x-4 border-b border-rule px-3.5 pb-2 text-sm text-muted md:grid">
              <span className="col-span-6">{t.columns.tenants}</span>
              <span className="col-span-3">{t.columns.from}</span>
              <span className="col-span-3">{t.columns.to}</span>
            </div>
            <ul className="flex flex-col divide-y divide-rule">
              {previous.map((lease) => {
                const cancelled = lease.cancelled_at !== null;
                const to = cancelled || !lease.end_date ? null : date(lease.end_date);
                return (
                  <li key={lease.id}>
                    <Link href={`${base}/${lease.id}`} className="grid min-h-14 grid-cols-12 items-center gap-x-4 rounded-2xl px-4 py-2.5 hover:bg-surface-2">
                      <span className="col-span-11 flex min-w-0 flex-wrap items-center gap-2 md:col-span-6">
                        <span className={`font-semibold ${cancelled ? "text-muted" : ""}`}>{tenantNames(lease)}</span>
                        {cancelled && <span className={tagClass}>{t.cancelledTag}</span>}
                      </span>
                      {/* On a phone the dates share one line under the names; from md they get their own columns. */}
                      <span className="col-span-11 text-sm text-muted tabular-nums md:col-span-3 md:text-base md:text-ink">
                        <span className="md:hidden">{cancelled ? t.wasToStart.replace("{date}", date(lease.start_date)) : `${date(lease.start_date)} – ${to}`}</span>
                        <span className={`hidden md:inline ${cancelled ? "text-muted" : ""}`}>{date(lease.start_date)}</span>
                      </span>
                      <span className={`hidden tabular-nums md:col-span-2 md:block ${cancelled ? "text-muted" : ""}`}>{to ?? "—"}</span>
                      <span className="col-start-12 row-span-2 row-start-1 self-center justify-self-end text-muted md:row-span-1 md:row-start-auto">
                        <ChevronRightIcon />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      )}
    </div>
  );
}
