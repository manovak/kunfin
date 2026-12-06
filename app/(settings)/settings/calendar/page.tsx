import { headers } from "next/headers";
import { ConfirmButton } from "@/components/form-parts";
import { colorOf } from "@/components/company-tile";
import { requireMember } from "@/lib/auth";
import { feedEventsOf } from "@/lib/calendar-link";
import { messages } from "@/lib/i18n";
import { formatDate, todayIso } from "@/lib/i18n/locale";
import { listOrganizations, logoSrc, shownName } from "@/lib/organization";
import { listPropertyUses } from "@/lib/properties";
import { createClient } from "@/lib/supabase/server";
import { buttonClass, cardClass, cardHeaderClass, dangerButtonClass, noteClass, rowClass, secondaryButtonClass, sectionTitleClass, statusTagClass, tagClass } from "@/lib/ui";
import { propertyUseOn } from "@/lib/uses";
import { nameOfUse } from "@/lib/use-name";
import { titled } from "@/lib/page-title";
import { SettingsTitle } from "../menu";
import { makeCalendarLink, turnOffCalendarLink } from "./actions";
import { HowToAdd, KindChoices, LinkActions, PropertyChoices, type CompanyChoice } from "./calendar-forms";

export const generateMetadata = titled((t) => t.settings.sections.calendar);

// How many of the coming events "Next in your calendar" lists.
const PREVIEW = 6;

// Settings → Calendar (YOU, everyone; docs/ui.md): one private link per person that a calendar app subscribes to
// (/cal/<token>.ics, lib/calendar-link.ts). Without one: what it does and Make my calendar link. With one: the link,
// Copy link and Add to my calendar, how to add it per app, what anyone with it sees, Make a new link and Turn off (each
// asks first); What it shows (a switch per kind), Which properties (per company, ticks), and Next in your calendar, the
// same events the link gives. A settings list like My account (max-w-3xl).
export default async function CalendarPage() {
  const member = await requireMember();
  const { settings, common, property: tp } = messages(member.locale);
  const t = settings.calendar;
  const supabase = await createClient();
  const { data: feed, error } = await supabase
    .from("calendar_feed")
    .select("user_id, token, kinds, skipped_property_ids, add_new, choices_saved_at, last_read_at")
    .eq("user_id", member.id)
    .maybeSingle();
  if (error) throw error;

  if (!feed) {
    return (
      <div className="flex flex-col gap-5">
        <SettingsTitle t={settings} section="calendar" />
        <section aria-labelledby="calendar-link" className={`${cardClass} max-w-3xl`}>
          <div className={cardHeaderClass}>
            <h2 id="calendar-link" className={sectionTitleClass}>
              {t.link}
            </h2>
            <span className={tagClass}>{t.off}</span>
          </div>
          <p className="text-muted">{t.intro}</p>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {t.introList.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <form action={makeCalendarLink}>
            <button className={buttonClass}>{t.make}</button>
          </form>
        </section>
      </div>
    );
  }

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto")?.split(",")[0].trim() || (host.startsWith("localhost") ? "http" : "https");
  const url = `${proto}://${host}/cal/${feed.token}.ics`;
  const [all, uses, properties, preview] = await Promise.all([
    listOrganizations(),
    listPropertyUses(),
    supabase.from("property").select("id, organization_id, street, type").is("archived_at", null).is("main_property_id", null).order("street"),
    feedEventsOf(feed),
  ]);
  if (properties.error) throw properties.error;
  const today = todayIso();
  const companies: CompanyChoice[] = all
    .filter((o) => !o.archived_at)
    .map((o) => ({
      id: o.id,
      name: shownName(o) || "—",
      logo: logoSrc({ slug: o.slug, logoPath: o.logo_path }),
      color: colorOf(all, o.id),
      properties: properties.data
        .filter((p) => p.organization_id === o.id)
        .map((p) => ({ id: p.id, street: p.street, use: nameOfUse(tp, propertyUseOn(uses.get(p.id) ?? [], today), p.type) })),
    }));
  // When a calendar last fetched it: the proof that adding it worked.
  const status = feed.last_read_at ? t.on.replace("{when}", formatDate(member.locale, todayIso(new Date(feed.last_read_at)))) : t.notRead;
  const coming = (preview?.events ?? []).filter((e) => e.date >= today).slice(0, PREVIEW);

  return (
    <div className="flex flex-col gap-5">
      <SettingsTitle t={settings} section="calendar" />
      <div className="flex max-w-3xl flex-col gap-5">
        <section aria-labelledby="calendar-link" className={cardClass}>
          <div className={`${cardHeaderClass} flex-wrap`}>
            <h2 id="calendar-link" className={sectionTitleClass}>
              {t.link}
            </h2>
            <span className={statusTagClass("connected")}>{status}</span>
          </div>
          <LinkActions url={url} t={t} />
          <p className="text-sm text-muted">{t.addHint}</p>
          <HowToAdd url={url} t={t} />
          <p className={noteClass}>{t.safety}</p>
          <div className="flex flex-wrap justify-between gap-2">
            <form action={makeCalendarLink}>
              <ConfirmButton question={t.newLinkQuestion} answer={t.newLink} tone="main" className={secondaryButtonClass}>
                {t.newLink}
              </ConfirmButton>
            </form>
            <form action={turnOffCalendarLink}>
              <ConfirmButton question={t.turnOffQuestion} answer={t.turnOff} className={dangerButtonClass}>
                {t.turnOff}
              </ConfirmButton>
            </form>
          </div>
        </section>

        <div className={cardClass}>
          <KindChoices kinds={feed.kinds} t={t} settings={settings} common={common} />
        </div>

        <div className={cardClass}>
          <PropertyChoices companies={companies} skipped={feed.skipped_property_ids} addNew={feed.add_new} t={t} settings={settings} common={common} />
        </div>

        <section aria-labelledby="calendar-next" className={cardClass}>
          <h2 id="calendar-next" className={sectionTitleClass}>
            {t.next}
          </h2>
          {coming.length === 0 ? (
            <p className="text-muted">{t.nextNone}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {coming.map((e) => (
                <li key={e.uid} className={`flex flex-wrap gap-x-4 gap-y-0.5 ${rowClass}`}>
                  <span className="w-24 shrink-0 text-sm text-muted tabular-nums">{formatDate(member.locale, e.date)}</span>
                  <span className="min-w-0 flex-1 font-medium break-words">{e.title}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-sm text-muted">{t.nextNote}</p>
        </section>
      </div>
    </div>
  );
}
