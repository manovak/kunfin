import { reopenReminder } from "@/app/(app)/reminders/actions";
import { EmptyState } from "@/components/empty-state";
import type { Messages } from "@/lib/i18n/en";
import { formatDate, todayIso, type Locale } from "@/lib/i18n/locale";
import type { getDoneReminders } from "@/lib/reminders";
import { chipButtonClass } from "@/lib/ui";

type Done = Awaited<ReturnType<typeof getDoneReminders>>[number];

// Done reminders, newest first: what was done, when and by whom (the Done page, and the Dashboard's Show done with
// since: only those done on or after that day). Any member can undo a one-off reminder, or the latest done time of a
// repeating one (which moves the reminder back to that date). Nothing changes on an archived property.
export function DoneList({ done, since, properties, locale, t, empty, className = "" }: {
  done: Done[];
  since?: string;
  properties: { id: string; street: string; archived_at: string | null }[];
  locale: Locale;
  t: Messages["reminders"];
  empty: string;
  className?: string;
}) {
  const names = new Map(properties.map((p) => [p.id, p.street]));
  const active = new Set(properties.filter((p) => !p.archived_at).map((p) => p.id));
  const latest = new Map<string, string>(); // repeating reminder → its latest done date
  for (const r of done) if (r.repeat_of && (latest.get(r.repeat_of) ?? "") < r.due_on) latest.set(r.repeat_of, r.due_on);
  const canUndo = (r: Done) => (!r.property_id || active.has(r.property_id)) && (!r.repeat_of || latest.get(r.repeat_of) === r.due_on);
  const doneDay = (r: Done) => todayIso(new Date(r.done_at ?? r.created_at));
  const shown = since ? done.filter((r) => doneDay(r) >= since) : done;
  if (shown.length === 0) return <EmptyState text={empty} />;
  return (
    <ul className={`flex flex-col ${className}`}>
      {shown.map((r) => {
        const doneOn = formatDate(locale, doneDay(r));
        const by = r.doneByName ?? (r.doneByFormer ? t.formerMember : null);
        const doneText = by ? t.doneBy.replace("{date}", doneOn).replace("{name}", by) : t.doneOn.replace("{date}", doneOn);
        const property = r.property_id ? names.get(r.property_id) : t.allProperties;
        return (
          <li key={r.id} className="flex flex-wrap items-center gap-x-3.5 gap-y-2 border-t border-rule px-5 py-3 first:border-t-0">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold break-words">{r.title}</span>
              <span className="block text-sm font-medium text-muted">
                {[property, t.dueOn.replace("{date}", formatDate(locale, r.due_on)), doneText].filter(Boolean).join(" · ")}
              </span>
            </span>
            {canUndo(r) && (
              <form action={reopenReminder.bind(null, r.id)}>
                <button type="submit" aria-label={`${t.undo}: ${r.title}`} className={chipButtonClass}>
                  {t.undo}
                </button>
              </form>
            )}
          </li>
        );
      })}
    </ul>
  );
}
