import type { Metadata } from "next";
import Link from "next/link";
import { AttentionRow, describe, type AttentionContext } from "@/components/attention";
import { DialogButton } from "@/components/dialog";
import { CompanySwitch } from "@/components/company-switch";
import { DoneList } from "@/components/done-list";
import { HomeCalendar } from "@/components/home-calendar";
import { groupAttention } from "@/lib/attention";
import { monthGrid } from "@/lib/calendar";
import { requireMember } from "@/lib/auth";
import { CURRENCIES } from "@/lib/currency";
import { messages } from "@/lib/i18n";
import { formatDate, formatWeekday, hourNow, plural, todayIso } from "@/lib/i18n/locale";
import { addDays } from "@/lib/lease-rules";
import { companyPath, getOrganization } from "@/lib/organization";
import { extraNamesOf, reminderProperties } from "@/lib/extras";
import { listCompanyAll, listExtras, listProperties } from "@/lib/properties";
import { getAttention, getCalendar, getDoneReminders } from "@/lib/reminders";
import { cardHeaderClass, noteClass, pageTitleClass, secondaryButtonClass, sectionTitleClass, textLinkClass } from "@/lib/ui";
import { ClearQuery } from "@/components/clear-query";
import { EmptyState } from "@/components/empty-state";
import { twoStepOf } from "@/lib/data/auth";
import { SearchOpener } from "./app-search";
import { GettingStarted } from "./getting-started";
import { CurrencySelect } from "./currency-select";
import { MoneyRows } from "./money-rows";
import { appTitle } from "@/lib/page-title";

// In the same segment as the app layout, so its template doesn't reach here: the whole title, "Dashboard · kunfin • Example Estate".
export async function generateMetadata(): Promise<Metadata> {
  const t = messages((await requireMember()).locale);
  return { title: { absolute: `${t.common.home} · ${await appTitle()}` } };
}

const SHOWN = 4; // Needs attention shows four lines; the rest scroll inside the card

// Dashboard (dashboard v2): greeting and "Show amounts in" (the viewer's currency for its amounts; reminders keep their
// own), then MoneyRows: the rentals' timeline beside Needs attention (what is late and the next 30 days, soonest
// first), the homes beside the month calendar. ?month=2026-10 picks the calendar's month. Archived properties never show.
export default async function HomePage({ searchParams }: PageProps<"/">) {
  const query = await searchParams;
  const member = await requireMember();
  const { locale } = member;
  const all = messages(locale);
  const { common, home: h, reminders: t } = all;
  const today = todayIso();
  const asked = typeof query.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(query.month) ? query.month : null;
  const month = asked ?? today.slice(0, 7);
  // The timeline's filter (?rentals=long_term): the whole card for that kind (MoneyRows).
  const only = query.rentals === "long_term" || query.rentals === "short_term" ? query.rentals : null;
  const monthDays = monthGrid(month).days;
  const organization = await getOrganization();
  const base = companyPath(organization);
  const [items, properties, calendar, done, extras] = await Promise.all([
    getAttention(),
    listProperties(),
    getCalendar(monthDays[0], monthDays[monthDays.length - 1]),
    getDoneReminders(),
    listExtras(organization.id),
  ]);
  const extraNames = extraNamesOf(await listCompanyAll(organization.id), all.property.types);
  // Signed in with a backup code (?backupCode=1, app/login/actions.ts): how many are left, once.
  const backupCodesLeft = query.backupCode === "1" ? (await twoStepOf(member.id)).codesLeft : null;
  const active = properties.filter((p) => !p.archived_at);
  // What is late first (its date in red), then the next 30 days; what comes later shows in the calendar.
  const { overdue, nextMonth } = groupAttention(items, today);
  const soon = overdue.length + nextMonth.length;
  const hour = hourNow();
  const weekday = formatWeekday(locale, today);
  const c: AttentionContext = {
    locale,
    t,
    today,
    member,
    propertyNames: new Map(active.map((p) => [p.id, `${p.street}, ${p.city}`])),
    properties: reminderProperties(active, extras, all.property.types),
    extraNames,
  };

  return (
    <div className="flex flex-col gap-6">
      {/* The company you are in, on a phone (two companies or more): the sidebar is hidden there. */}
      <div className="md:hidden">
        <CompanySwitch t={all} locale={locale} phone />
      </div>
      {/* A phone has no sidebar, so the app's search opens from here (app-search.tsx). */}
      <div className="md:hidden">
        <SearchOpener t={all.search} />
      </div>
      {/* The currency the amounts show in, top right; under the greeting on a phone. */}
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex flex-col gap-1">
          <h1 className={pageTitleClass}>
            {h.greeting[hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"].replace("{name}", member.name || member.email)}
          </h1>
          <p className="text-muted">
            {weekday.charAt(0).toUpperCase() + weekday.slice(1)}, {formatDate(locale, today)} · {soon === 0 ? h.needsYou.none : plural(locale, soon, h.needsYou)}
          </p>
        </div>
        <CurrencySelect label={h.showAmountsIn} currencies={["EUR", ...CURRENCIES.filter((code) => code !== "EUR").sort()]} picked={member.displayCurrency} />
      </header>

      {backupCodesLeft !== null && (
        <p role="status" className={noteClass}>
          <b className="font-semibold">{h.usedBackupCode.title.replace("{n}", String(backupCodesLeft))}</b>
          <span>
            {h.usedBackupCode.lead}{" "}
            <Link href="/settings/account" className={textLinkClass}>
              {h.usedBackupCode.link}
            </Link>
            .
          </span>
          <ClearQuery />
        </p>
      )}

      <GettingStarted member={member} t={h.start} propertyIds={properties.map((p) => p.id)} />

      {/* Needs attention shows four lines, the rest scroll inside; beside the timeline (xl) it is as tall as the timeline. */}
      <MoneyRows
        member={member}
        properties={active}
        today={today}
        only={only}
        month={asked}
        toDos={items.map((item) => ({ propertyId: item.propertyId, date: item.date, title: describe(item, c).title }))}
        attention={
          <section aria-labelledby="needs-attention" className="flex min-w-0 flex-col gap-3 rounded-3xl bg-surface px-1 pt-5 pb-4 shadow-card">
            <div className={`${cardHeaderClass} px-4`}>
              <div className="flex min-w-0 flex-col">
                <h2 id="needs-attention" className={sectionTitleClass}>
                  {h.needsAttention}
                </h2>
                <p className="text-sm text-muted">
                  {h.nextMonth}
                  {soon > SHOWN && ` · ${h.scrollForMore.replace("{n}", String(soon))}`}
                </p>
              </div>
              <DialogButton label={t.showDone} buttonClassName={`${secondaryButtonClass} shrink-0 whitespace-nowrap`} title={h.doneTitle} width="max-w-2xl">
                <div className="-mx-5 flex flex-col gap-4 md:-mx-6">
                  <DoneList done={done} since={addDays(today, -30)} properties={properties} locale={locale} t={t} empty={h.doneNone} className="md:*:px-6" />
                  <Link href={`${base}/reminders/done`} className={`${textLinkClass} mx-5 self-start text-sm md:mx-6`}>
                    {h.allDone}
                  </Link>
                </div>
              </DialogButton>
            </div>
            {/* Four lines of 84 px (the date above the title) and their 6 px gaps; beside the timeline as tall as the card
                leaves (h-0 + flex-1, so the list never makes the row taller). */}
            <div className="h-88.5 overflow-y-auto xl:h-0 xl:min-h-88.5 xl:flex-1">
              {soon === 0 ? (
                <div className="px-4">
                  <EmptyState text={h.nothing} />
                </div>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {[...overdue, ...nextMonth].map((item) => (
                    <AttentionRow key={item.key} item={item} c={c} highlight oneLine />
                  ))}
                </ul>
              )}
            </div>
          </section>
        }
        calendar={
          <HomeCalendar
            base={base}
            month={month}
            keep={only ? `&rentals=${only}` : ""}
            items={calendar}
            c={c}
            labels={{ ...h.calendar, previousMonth: common.previousMonth, nextMonth: common.nextMonth, close: common.close }}
            className="min-w-0 rounded-3xl bg-surface p-5 shadow-card"
          />
        }
      />
    </div>
  );
}
