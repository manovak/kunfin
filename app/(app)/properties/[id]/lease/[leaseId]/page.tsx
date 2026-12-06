import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeftIcon } from "@/components/icons";
import { requireMember } from "@/lib/auth";
import { getDocuments, sectionDocuments } from "@/lib/documents";
import { messages } from "@/lib/i18n";
import { todayIso } from "@/lib/i18n/locale";
import { getLease } from "@/lib/leases";
import { getProperty, getPropertyUses } from "@/lib/properties";
import { LeaseDocuments } from "../lease-documents";
import { LeaseView } from "../lease-view";
import { takesLeases, UseNote } from "../use-note";
import { canEdit } from "@/lib/roles";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.property.tabs.lease);

// One lease on its own page, opened from Previous leases (works for any lease of the property). An ended or cancelled
// lease is kept as it was: documents can still be added (not once the property takes no leases: a home), and a deposit
// return not recorded yet. A current or future one's documents change in its Edit (a co-owner's Documents).
export default async function LeaseDetailPage({ params, searchParams }: PageProps<"/properties/[id]/lease/[leaseId]">) {
  const [{ id, leaseId }, query] = await Promise.all([params, searchParams]);
  const member = await requireMember();
  const [property, lease, documents, uses] = await Promise.all([getProperty(id), getLease(id, leaseId), getDocuments(id), getPropertyUses(id)]);
  if (!property || !lease) notFound();
  const { lease: t, documents: td, property: tp, common } = messages(member.locale);
  const today = todayIso();
  const archived = property.archived_at !== null;
  const ended = lease.end_date !== null && lease.end_date < today;
  const locked = lease.cancelled_at !== null || ended;
  const title = lease.cancelled_at ? t.cancelledOne : locked ? t.previousOne : lease.start_date > today ? t.future : t.current;
  return (
    <div className="flex flex-col gap-4">
      <Link href={`/properties/${id}/lease`} className="inline-flex items-center gap-1 self-start text-sm font-medium text-muted hover:text-ink">
        <ChevronLeftIcon />
        {tp.tabs.lease}
      </Link>
      <UseNote uses={uses} today={today} locale={member.locale} t={t} names={tp.uses} />
      <LeaseView
        lease={lease}
        title={title}
        note={locked ? <p className="text-sm text-muted">{lease.cancelled_at ? t.cancelledNote : t.endedNote}</p> : undefined}
        locale={member.locale}
        owner={canEdit(member)}
        archived={archived}
        propertyId={id}
        today={today}
        askedYear={query.year}
        common={common}
        t={t}
        documents={
          <LeaseDocuments propertyId={id} leaseId={lease.id} documents={documents} member={member} locale={member.locale} canAdd={locked && !archived && takesLeases(uses, today)} t={td} />
        }
        editDocuments={sectionDocuments(documents.filter((d) => d.lease_id === lease.id), member, !archived)}
        files={td}
      />
    </div>
  );
}
