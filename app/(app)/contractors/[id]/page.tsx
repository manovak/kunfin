import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DocumentChips, DocumentList } from "@/components/document-list";
import { ChevronLeftIcon, GlobeIcon, PinIcon } from "@/components/icons";
import { requireMember } from "@/lib/auth";
import { websiteLabel } from "@/lib/companies";
import { getContractor, listContractorJobs } from "@/lib/contractor-data";
import { byName, isTrade } from "@/lib/contractors";
import { countryOptions } from "@/lib/countries";
import { listCompanyUses } from "@/lib/costs";
import { messages } from "@/lib/i18n";
import { formatDate, formatMoney, plural } from "@/lib/i18n/locale";
import { companyPath, getOrganization } from "@/lib/organization";
import { listProperties } from "@/lib/properties";
import { canOwn } from "@/lib/roles";
import {
  buttonClass,
  capsLabelClass,
  cardClass,
  iconLineClass,
  lineIconClass,
  pageTitleClass,
  secondaryButtonClass,
  sectionTitleClass,
  tagClass,
  textLinkClass,
} from "@/lib/ui";
import { archiveContractor, removeContractor } from "../actions";
import { ContractorDialog } from "../contractor-dialog";
import { ContactLines } from "../contractor-list";
import { contactView, contractorAddress, phoneCountryFor, toEdit } from "../contractor-view";

// A contractor's page: its trades, website and address; its contacts alphabetically (the main one tagged) and its
// notes; every job it did from the maintenance log (on the properties you can see), with what it cost and its documents,
// which the Documents card also collects (they are added to the job, so they follow its property's company). Owners: Edit
// (Remove when nothing uses it, else Archive) and, when archived, Restore.
export async function generateMetadata({ params }: PageProps<"/contractors/[id]">): Promise<Metadata> {
  const contractor = await getContractor((await params).id);
  return contractor ? { title: contractor.name } : {};
}

export default async function ContractorPage({ params }: PageProps<"/contractors/[id]">) {
  const member = await requireMember();
  const contractor = await getContractor((await params).id);
  if (!contractor) notFound();
  const t = messages(member.locale);
  const c = t.contractors;
  const [jobs, uses, org, properties] = await Promise.all([listContractorJobs(contractor.id), listCompanyUses(), getOrganization(), listProperties()]);
  const documents = jobs.flatMap((j) => j.document).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const archived = contractor.archived_at !== null;
  const owner = canOwn(member);
  const address = contractorAddress(contractor, member.locale);
  const currencies = new Set(jobs.filter((j) => j.cost_cents !== null).map((j) => j.currency));
  const total = currencies.size === 1 ? formatMoney(member.locale, jobs.reduce((sum, j) => sum + (j.cost_cents ?? 0), 0), [...currencies][0]) : null;
  const phoneCountry = phoneCountryFor(contractor, properties.map((p) => p.country));
  const removal = archived
    ? undefined
    : (uses.get(contractor.id) ?? 0) > 0
      ? { verb: "archive" as const, label: c.archive, question: c.archiveConfirm.replace("{name}", contractor.name), action: archiveContractor.bind(null, contractor.id, true) }
      : { verb: "remove" as const, label: c.remove, question: c.removeConfirm.replace("{name}", contractor.name), action: removeContractor.bind(null, contractor.id) };

  return (
    <div className="flex flex-col gap-5">
      <Link href={`${companyPath(org, "/contractors")}${archived ? "?archived=1" : ""}`} className="inline-flex min-h-10 items-center gap-1 self-start text-sm text-muted hover:text-ink">
        <ChevronLeftIcon />
        {c.back}
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-2">
          <h1 className={`${pageTitleClass} break-words`}>{contractor.name}</h1>
          <span className="flex flex-wrap gap-1.5">
            {archived && <span className={tagClass}>{c.archivedTag}</span>}
            {contractor.trades.filter(isTrade).map((trade) => (
              <span key={trade} className={tagClass}>
                {c.trades[trade]}
              </span>
            ))}
          </span>
          {contractor.website && (
            <span className={`${iconLineClass} text-sm`}>
              <span className={lineIconClass}>
                <GlobeIcon />
              </span>
              <a href={contractor.website} target="_blank" rel="noopener noreferrer" className={textLinkClass}>
                {websiteLabel(contractor.website)} ↗
              </a>
            </span>
          )}
          {address && (
            <span className={`${iconLineClass} text-sm text-muted`}>
              <span className={lineIconClass}>
                <PinIcon />
              </span>
              {address}
            </span>
          )}
        </div>
        {owner && (
          <div className="flex gap-2">
            {archived && (
              <form action={archiveContractor.bind(null, contractor.id, false)}>
                <button type="submit" className={secondaryButtonClass}>
                  {c.restore}
                </button>
              </form>
            )}
            <ContractorDialog
              t={c}
              label={c.edit}
              buttonClassName={buttonClass}
              contractor={toEdit(contractor, member.locale, phoneCountry)}
              countries={countryOptions(member.locale)}
              phoneCountry={phoneCountry}
              removal={removal}
            />
          </div>
        )}
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-5">
        <div className="flex flex-col gap-5 lg:col-span-2">
          <section aria-labelledby="contacts" className={`${cardClass} gap-0`}>
            <h2 id="contacts" className={`${sectionTitleClass} pb-3`}>
              {c.contacts} · {contractor.company_contact.length}
            </h2>
            {contractor.company_contact.length === 0 && <p className="text-sm text-muted">{c.noContacts}</p>}
            {byName(contractor.company_contact, member.locale).map((person) => (
              <div key={person.id} className="py-1">
                <ContactLines contact={contactView(person)} role={person.role} tag={person.is_main && <span className={tagClass}>{c.mainContact}</span>} />
              </div>
            ))}
          </section>
          {documents.length > 0 && (
            <section aria-labelledby="documents" className={cardClass}>
              <h2 id="documents" className={sectionTitleClass}>
                {t.documents.title} · {documents.length}
              </h2>
              <DocumentList documents={documents} locale={member.locale} canRemove={() => false} labels={t.documents} />
            </section>
          )}
          {contractor.notes && (
            <section aria-labelledby="notes" className={cardClass}>
              <h2 id="notes" className={sectionTitleClass}>
                {c.notes}
              </h2>
              <p className="text-sm whitespace-pre-line">{contractor.notes}</p>
            </section>
          )}
        </div>

        <section aria-labelledby="work" className={`${cardClass} lg:col-span-3`}>
          <h2 id="work" className={sectionTitleClass}>
            {c.work}
            {jobs.length > 0 && ` · ${plural(member.locale, jobs.length, c.jobs)}`}
            {total && ` · ${total}`}
          </h2>
          {jobs.length === 0 ? (
            <p className="text-sm text-muted">{c.noJobs}</p>
          ) : (
            <div className="flex flex-col gap-2">
              <ul className="flex flex-col">
                <li aria-hidden="true" className={`${capsLabelClass} grid grid-cols-12 gap-3 pb-2 max-sm:hidden`}>
                  <span className="col-span-3">{c.columns.date}</span>
                  <span className="col-span-3">{c.columns.property}</span>
                  <span className="col-span-4">{c.columns.work}</span>
                  <span className="col-span-2 text-right">{c.columns.cost}</span>
                </li>
                {jobs.map((job) => (
                  // The row opens the job's Maintenance tab; its documents (above that link) open the file.
                  <li key={job.id} className="relative grid grid-cols-12 gap-x-3 gap-y-0.5 border-t border-rule py-3 text-sm hover:text-brand">
                    <span className="col-span-6 text-muted tabular-nums sm:col-span-3">{formatDate(member.locale, job.done_on)}</span>
                    <span className="col-span-6 text-right font-semibold tabular-nums sm:order-last sm:col-span-2">
                      {job.cost_cents !== null ? formatMoney(member.locale, job.cost_cents, job.currency) : "—"}
                    </span>
                    <span className="col-span-12 sm:col-span-3">{job.property?.street}</span>
                    <div className="col-span-12 flex min-w-0 flex-col gap-2 sm:col-span-4">
                      <Link href={`/properties/${job.property_id}/maintenance`} className="break-words before:absolute before:inset-0">
                        {job.work}
                      </Link>
                      {job.document.length > 0 && (
                        <div className="relative text-ink">
                          <DocumentChips documents={job.document} canRemove={() => false} labels={t.documents} />
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted">{c.jobsNote}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
