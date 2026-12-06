import { colorOf, CompanyTile } from "@/components/company-tile";
import { LockIcon } from "@/components/icons";
import { requireMember } from "@/lib/auth";
import { messages } from "@/lib/i18n";
import { plural } from "@/lib/i18n/locale";
import { getOrganization, listOrganizations, logoSrc, shownName } from "@/lib/organization";
import { createClient } from "@/lib/supabase/server";
import {
  cardClass,
  cardHeaderClass,
  noteClass,
  secondaryButtonClass,
  sectionTitleClass,
  segmentClass,
  segmentedClass,
  settingLabelClass,
  settingRowClass,
  smallButtonClass,
  statusTagClass,
  switchClass,
} from "@/lib/ui";
import { SettingsTitle } from "../menu";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.settings.sections.notifications);

const OFTEN = ["weekly", "daily", "instant", "none"] as const;
// Each topic and whether its email would start switched on.
const TOPICS = [
  ["reminders", true],
  ["rentLate", true],
  ["leaseEnding", true],
  ["insurance", true],
  ["missing", true],
  ["fromOthers", false],
  ["guests", false],
] as const;

// Notifications, a placeholder laid out like My account: what each member will choose once the app can send email
// (roadmap: email reminders). Everything is drawn in one disabled fieldset; nothing is saved. Email and Phone are a
// column each, Phone faded further until phone notifications exist. From which companies shows with 2+ companies.
export default async function NotificationsPage() {
  const member = await requireMember();
  const { settings: t } = messages(member.locale);
  const n = t.notifications;
  const supabase = await createClient();
  const [all, current, properties] = await Promise.all([
    listOrganizations(),
    getOrganization(),
    supabase.from("property").select("organization_id").is("archived_at", null).is("main_property_id", null), // extras not counted
  ]);
  if (properties.error) throw properties.error;
  const companies = all.filter((o) => !o.archived_at);
  const value = "min-w-0 flex-1";
  const hint = "block text-sm font-normal text-muted";
  const cell = "flex w-16 shrink-0 flex-col items-center gap-1 sm:w-24";

  return (
    <div className="flex flex-col gap-5">
      <SettingsTitle t={t} section="notifications" />
      <p className={`${noteClass} max-w-3xl`}>
        <b className="font-semibold">{t.status.soon}</b>
        {n.soonText}
      </p>
      <fieldset disabled className="flex max-w-3xl min-w-0 flex-col gap-5">
        <section aria-labelledby="email" className={`${cardClass} gap-1`}>
          <div className={`${cardHeaderClass} flex-wrap`}>
            <h2 id="email" className={sectionTitleClass}>
              {n.email}
            </h2>
            <button type="button" className={secondaryButtonClass}>
              {n.test}
            </button>
          </div>
          <div className={settingRowClass}>
            <span className={settingLabelClass}>{n.sendTo}</span>
            <span className={value}>
              <span className="font-semibold break-words">{member.email}</span>
              <span className={hint}>{n.sendToHint}</span>
            </span>
            <span className="text-muted">
              <LockIcon />
            </span>
          </div>
          <div className={settingRowClass}>
            <span className={settingLabelClass}>{n.howOften}</span>
            <span className={`${value} flex flex-col items-start gap-1.5`}>
              {/* On a phone one choice under the other, so the pill never wraps into a blob. */}
              <span className={`${segmentedClass} max-sm:w-full max-sm:flex-col max-sm:rounded-3xl`}>
                {OFTEN.map((key) => (
                  <label key={key} className={segmentClass}>
                    <input type="radio" name="often" defaultChecked={key === "weekly"} className="sr-only" />
                    {n.often[key]}
                  </label>
                ))}
              </span>
              <span className={hint}>{n.oftenHint}</span>
            </span>
          </div>
          <div className={settingRowClass}>
            <span className={settingLabelClass}>{n.when}</span>
            <span className={value}>
              <span className="font-semibold">{n.whenValue}</span>
              <span className={hint}>{n.zone.replace("{zone}", current.timeZone)}</span>
            </span>
            <button type="button" className={smallButtonClass}>
              {n.edit}
            </button>
          </div>
          <div className={settingRowClass}>
            <span className={settingLabelClass}>{n.pauseLabel}</span>
            <span className={value}>
              <span className="font-semibold">{n.notPaused}</span>
              <span className={hint}>{n.pauseHint}</span>
            </span>
            <button type="button" className={smallButtonClass}>
              {n.pause}
            </button>
          </div>
        </section>

        <section aria-labelledby="what" className={`${cardClass} gap-1`}>
          <div className={cardHeaderClass}>
            <h2 id="what" className={sectionTitleClass}>
              {n.what}
            </h2>
          </div>
          <div className="flex items-end gap-4 pb-2 text-sm text-muted">
            <span className={value}>{n.topic}</span>
            <span className={cell}>{n.email}</span>
            <span className={`${cell} text-faint`}>
              <span className={`${statusTagClass("soon")} whitespace-nowrap`}>{t.status.soon}</span>
              {n.phone}
            </span>
          </div>
          {TOPICS.map(([key, on]) => (
            <div key={key} className={`${settingRowClass} flex-nowrap`}>
              <span className={value}>
                <span className="font-semibold">{n.topics[key].title}</span>
                <span className={hint}>{n.topics[key].hint}</span>
              </span>
              <span className={cell}>
                <input type="checkbox" defaultChecked={on} aria-label={`${n.topics[key].title} · ${n.email}`} className={switchClass} />
              </span>
              <span className={`${cell} opacity-60`}>
                <input type="checkbox" aria-label={`${n.topics[key].title} · ${n.phone}`} className={switchClass} />
              </span>
            </div>
          ))}
          <p className="pt-2 text-sm text-muted">{n.always}</p>
        </section>

        {/* Your own calendar link (one per person, so here rather than in Integrations, which only owners see). */}
        <section aria-labelledby="calendar" className={`${cardClass} gap-1`}>
          <h2 id="calendar" className={sectionTitleClass}>
            {t.integrations.calendar.title}
          </h2>
          <div className={settingRowClass}>
            <span className={value}>
              <span className="font-semibold">{n.calendarLink}</span>
              <span className={hint}>{t.integrations.calendar.text}</span>
            </span>
            <span className={statusTagClass("soon")}>{t.status.soon}</span>
          </div>
        </section>

        {companies.length > 1 && (
          <section aria-labelledby="companies" className={`${cardClass} gap-1`}>
            <div className={cardHeaderClass}>
              <h2 id="companies" className={sectionTitleClass}>
                {n.companies}
              </h2>
            </div>
            {companies.map((company) => {
              const name = shownName(company) || "—";
              const count = properties.data.filter((p) => p.organization_id === company.id).length;
              return (
                <label key={company.id} className={`${settingRowClass} flex-nowrap`}>
                  <CompanyTile
                    name={name}
                    logo={logoSrc({ slug: company.slug, logoPath: company.logo_path })}
                    color={colorOf(all, company.id)}
                    className="size-9 rounded-xl text-xs"
                  />
                  <span className={`${value} font-semibold break-words`}>{name}</span>
                  <span className="shrink-0 text-sm text-muted">{count ? plural(member.locale, count, t.companyList.properties) : t.companyList.noProperties}</span>
                  <input type="checkbox" defaultChecked className={switchClass} />
                </label>
              );
            })}
            <p className="pt-2 text-sm text-muted">{n.companiesNote}</p>
          </section>
        )}
      </fieldset>
    </div>
  );
}
