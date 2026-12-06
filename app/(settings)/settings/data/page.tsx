import Link from "next/link";
import { LockIcon } from "@/components/icons";
import { daysUntil } from "@/lib/attention";
import { requireAdmin } from "@/lib/auth";
import { messages } from "@/lib/i18n";
import { formatDate, formatSize, plural, todayIso } from "@/lib/i18n/locale";
import { getLastBackup } from "@/lib/last-backup";
import { addDays } from "@/lib/lease-rules";
import { listTenantReviews } from "@/lib/leases";
import { getOrganization } from "@/lib/organization";
import { listPeople } from "@/lib/person-data";
import { isEmptyCopy } from "@/lib/properties";
import { createClient } from "@/lib/supabase/server";
import { dueBy } from "@/lib/tenant-review";
import { cardClass, noteClass, sectionTitleClass, settingLabelClass, settingRowClass, textLinkClass } from "@/lib/ui";
import { BackupButton } from "../backup-button";
import { CheckBackupButton } from "../check-backup";
import { ExportButton, YearDocumentsButton } from "../export-dialog";
import { FormerTenants } from "../former-tenants";
import { SettingsTitle } from "../menu";
import { PersonDataButton } from "../person-data";
import { RestoreButton } from "../restore-button";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.settings.sections.data);

// Backup & Export (administrators): a settings list like My account. Backup, on a computer only: Download, Last backup
// (who and when; the Dashboard reminds 30 days later), Check a backup (a ZIP read in the browser) and Restore, which works only on a new, empty copy (locked
// otherwise). Export: a company's year to Excel (a phone too), and its documents as one ZIP (a computer). Personal data:
// former tenants' contact details to review, and one person's data to see and download (a phone too). Storage: the data's and the files' size (a computer only).
export default async function DataPage({ searchParams }: PageProps<"/settings/data">) {
  const member = await requireAdmin();
  const { settings: t, reminders } = messages(member.locale);
  const b = t.backup;
  const supabase = await createClient();
  const [empty, last, usage, organizations, current, reviews, query, people] = await Promise.all([
    isEmptyCopy(),
    getLastBackup(),
    supabase.rpc("storage_usage").single(),
    supabase.from("organization").select("id, name").order("name"),
    getOrganization(),
    listTenantReviews(),
    searchParams,
    listPeople(),
  ]);
  // Former tenants due now or within the reminders' 30 days (every company); ?review=tenants opens them (Needs attention).
  const due = dueBy(reviews, addDays(todayIso(), 30));
  if (usage.error) throw usage.error;
  if (organizations.error) throw organizations.error;
  // Export: every company (an archived one's past years too), this one first picked; this year and the 9 before, last year picked.
  const companies = organizations.data.map((o) => ({ id: o.id, name: o.name ?? process.env.ORG_NAME ?? "—" }));
  const thisYear = Number(todayIso().slice(0, 4));
  const years = Array.from({ length: 10 }, (_, i) => String(thisYear - i));
  const value = "min-w-0 flex-1";
  const hint = "block text-sm font-normal text-muted";

  let lastLine = b.last.none;
  if (last) {
    const { data: people, error } = await supabase.rpc("member_directory");
    if (error) throw error;
    const person = people.find((p) => p.user_id === last.created_by);
    const day = todayIso(new Date(last.created_at));
    const ago = daysUntil(todayIso(), day);
    lastLine = `${b.last.value.replace("{date}", formatDate(member.locale, day)).replace("{name}", person?.display_name || person?.email || reminders.formerMember)} · ${
      ago === 0 ? b.last.today : plural(member.locale, ago, b.last.ago)
    }`;
  }

  return (
    <div className="flex flex-col gap-5">
      <SettingsTitle t={t} section="data" />
      <div className="flex max-w-3xl flex-col gap-5">
        {/* A phone: the backup works on a computer, but when the last one was made is worth knowing anywhere. */}
        <p className={`${noteClass} md:hidden`}>
          <b className="font-semibold">
            {b.last.label}: {lastLine}
          </b>
          {t.data.computerOnly}
        </p>
        <section aria-labelledby="backup" className={`${cardClass} gap-1 max-md:hidden`}>
          <h2 id="backup" className={sectionTitleClass}>
            {b.title}
          </h2>
          <div className={settingRowClass}>
            <span className={settingLabelClass}>{b.downloadLabel}</span>
            <span className={value}>
              <span className="font-semibold">{b.what}</span>
              <span className={hint}>{b.hint}</span>
            </span>
            <BackupButton labels={b} />
          </div>
          <div className={settingRowClass}>
            <span className={settingLabelClass}>{b.last.label}</span>
            <span className={value}>
              <span className="font-semibold">{lastLine}</span>
              <span className={hint}>{b.last.hint}</span>
            </span>
          </div>
          <div className={settingRowClass}>
            <span className={settingLabelClass}>{b.check.label}</span>
            <span className={value}>
              <span className="font-semibold">{b.check.what}</span>
              <span className={hint}>{b.check.hint}</span>
            </span>
            <CheckBackupButton t={b.check} />
          </div>
          {/* Restore only into a new, empty copy, so it can never replace data; locked while this copy has some. */}
          <div className={settingRowClass}>
            <span className={settingLabelClass}>{b.restore.title}</span>
            <span className={value}>
              <span className="font-semibold">{b.restore.what}</span>
              <span className={hint}>{empty ? b.restore.hint : b.restore.unavailable}</span>
            </span>
            {empty ? (
              <div className="w-full sm:pl-52">
                <RestoreButton t={b.restore} />
              </div>
            ) : (
              <span className="text-muted">
                <LockIcon />
              </span>
            )}
          </div>
          <p className="pt-2 text-sm text-muted">
            {t.asIs}{" "}
            <Link href="/settings/about" className={textLinkClass}>
              {t.about.responsibilities}
            </Link>
          </p>
        </section>

        <section aria-labelledby="export" className={`${cardClass} gap-1`}>
          <h2 id="export" className={sectionTitleClass}>
            {t.data.export.title}
          </h2>
          <div className={settingRowClass}>
            <span className={settingLabelClass}>{t.data.export.excel}</span>
            <span className={value}>
              <span className="font-semibold">{t.data.export.what}</span>
              <span className={hint}>{t.data.export.hint}</span>
            </span>
            <ExportButton t={t.data.export} href="/settings/data/export" companies={companies} company={current.id} years={years} year={years[1]} />
          </div>
          {/* Many files fetched one by one and packed here: a computer only, as the backup. */}
          <div className={`${settingRowClass} max-md:hidden`}>
            <span className={settingLabelClass}>{t.data.documents.label}</span>
            <span className={value}>
              <span className="font-semibold">{t.data.documents.what}</span>
              <span className={hint}>{t.data.documents.hint}</span>
            </span>
            <YearDocumentsButton t={t.data.documents} labels={t.data.export} companies={companies} company={current.id} years={years} year={years[1]} />
          </div>
        </section>

        {/* Former tenants' contact details (3 years after they left) and lease documents (11), a row per person due,
            each with Review (a phone too). */}
        <section aria-labelledby="personal" className={`${cardClass} gap-1`}>
          <h2 id="personal" className={sectionTitleClass}>
            {t.personal.title}
          </h2>
          <div className={settingRowClass}>
            <span className={settingLabelClass}>{t.personal.former}</span>
            <span className={value}>
              {due.length === 0 && <span className="font-semibold">{t.personal.none}</span>}
              <span className={hint}>{t.personal.hint}</span>
            </span>
          </div>
          {due.length > 0 && <FormerTenants t={t.personal} tenants={due} open={typeof query.review === "string" ? query.review : null} />}
          <div className={settingRowClass}>
            <span className={settingLabelClass}>{t.personal.person.label}</span>
            <span className={value}>
              <span className="font-semibold">{people.length > 0 ? t.personal.person.what : t.personal.person.none}</span>
              <span className={hint}>{t.personal.person.hint}</span>
            </span>
            {people.length > 0 && <PersonDataButton t={t.personal.person} href="/settings/data/person" people={people} />}
          </div>
        </section>

        {/* What kunfin stores, as the database reports it, so right on any host; no limit, as hosts differ. */}
        <section aria-labelledby="storage" className={`${cardClass} gap-1 max-md:hidden`}>
          <h2 id="storage" className={sectionTitleClass}>
            {t.storage.title}
          </h2>
          <div className={settingRowClass}>
            <span className={settingLabelClass}>{t.storage.data}</span>
            <span className={value}>
              <span className="font-semibold tabular-nums">{formatSize(member.locale, usage.data.data_bytes)}</span>
              <span className={hint}>{t.storage.dataHint}</span>
            </span>
          </div>
          <div className={settingRowClass}>
            <span className={settingLabelClass}>{t.storage.files}</span>
            <span className={value}>
              <span className="font-semibold tabular-nums">
                {plural(member.locale, usage.data.files, t.storage.count).replace("{size}", formatSize(member.locale, usage.data.file_bytes))}
              </span>
              <span className={hint}>{t.storage.filesHint}</span>
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}
