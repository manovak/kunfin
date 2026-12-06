import Link from "next/link";
import { requireMember } from "@/lib/auth";
import { messages } from "@/lib/i18n";
import { companyPath, getOrganization } from "@/lib/organization";
import { listProperties } from "@/lib/properties";
import { getDoneReminders } from "@/lib/reminders";
import { pageTitleClass, secondaryButtonClass } from "@/lib/ui";
import { DoneList } from "@/components/done-list";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.reminders.doneTitle);

// The Done list: everything done, newest first (DoneList), with Undo. The Dashboard's Show done lists the last 30 days.
export default async function DoneRemindersPage() {
  const member = await requireMember();
  const t = messages(member.locale).reminders;
  const [done, properties] = await Promise.all([getDoneReminders(), listProperties()]);

  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className={pageTitleClass}>{t.doneTitle}</h1>
        <Link href={companyPath(await getOrganization())} className={`${secondaryButtonClass} inline-flex items-center`}>
          {t.backHome}
        </Link>
      </div>
      <DoneList done={done} properties={properties} locale={member.locale} t={t} empty={t.doneNone} className="rounded-3xl bg-surface shadow-card" />
    </div>
  );
}
