import { signOut } from "@/app/actions";
import { SubmitButton } from "@/components/form-parts";
import { deleteRefusal } from "@/lib/account";
import { listMySessions, requireMember } from "@/lib/auth";
import { deviceName } from "@/lib/devices";
import { messages } from "@/lib/i18n";
import { formatDate, todayIso } from "@/lib/i18n/locale";
import { listOrganizations, shownName } from "@/lib/organization";
import { isRole } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import {
  cardClass,
  cardHeaderClass,
  secondaryButtonClass,
  sectionTitleClass,
  settingLabelClass,
  settingRowClass,
  smallButtonClass,
  statusTagClass,
} from "@/lib/ui";
import { SettingsTitle } from "../menu";
import { endSession, signOutOthers } from "./actions";
import { AccessibilityPreferences, DeleteAccountDialog, EmailDialog, NameDialog, PasswordDialog, Preferences } from "./settings-forms";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.settings.sections.account);

// My account (draft B): one calm list, a row per thing. Profile, Sign-in & security, where you're signed in, then
// language and appearance, which save at once; Sign out at the bottom. Changing the name or the password opens a dialog.
export default async function AccountPage() {
  const member = await requireMember();
  const { settings: t, common } = messages(member.locale);
  const supabase = await createClient();
  const [sessions, all, mine] = await Promise.all([
    listMySessions(),
    listOrganizations(),
    supabase.from("membership").select("organization_id, role").eq("user_id", member.id),
  ]);
  if (mine.error) throw mine.error;
  // Your role in each active company, A–Z ("Owner in Example Estate · Editor in Coastal Rentals"); an administrator's is
  // everything, everywhere. One kind of role keeps its own help line, several get one line for all.
  const roles = all
    .filter((o) => !o.archived_at)
    .flatMap((o) => {
      const role = mine.data.find((m) => m.organization_id === o.id)?.role;
      return isRole(role) ? [{ company: shownName(o) || "—", role }] : [];
    });
  const kinds = new Set(roles.map((r) => r.role));
  const refusal = await deleteRefusal(member);
  const roleLine = member.isAdmin
    ? t.roles.admin
    : roles.map((r) => t.members.rolesRow.in.replace("{role}", t.roles[r.role]).replace("{company}", r.company)).join(" · ") || t.members.rolesRow.none;
  const roleHint = member.isAdmin ? t.roleHelp.admin : kinds.size === 1 ? t.roleHelp[[...kinds][0]] : kinds.size > 1 ? t.roleHelpMany : "";
  const date = (timestamp: string) => formatDate(member.locale, todayIso(new Date(timestamp)));
  const value = "min-w-0 flex-1";
  const hint = "block text-sm font-normal text-muted";

  return (
    <div className="flex flex-col gap-5">
      <SettingsTitle t={t} section="account" />
      <div className="flex max-w-3xl flex-col gap-5">
        <section aria-labelledby="profile" className={`${cardClass} gap-1`}>
          <h2 id="profile" className={sectionTitleClass}>
            {t.profile}
          </h2>
          <div className={settingRowClass}>
            <span className={settingLabelClass}>{t.name}</span>
            <span className={`${value} font-semibold break-words`}>{member.name}</span>
            <NameDialog t={t} common={common} name={member.name} />
          </div>
          <div className={settingRowClass}>
            <span className={settingLabelClass}>{t.email}</span>
            <span className={value}>
              <span className="font-semibold break-words">{member.email}</span>
              <span className={hint}>{t.emailHint}</span>
            </span>
            <EmailDialog t={t} common={common} />
          </div>
          <div className={settingRowClass}>
            <span className={settingLabelClass}>{t.role}</span>
            <span className={value}>
              <span className="font-semibold">{roleLine}</span>
              {roleHint && <span className={hint}>{roleHint}</span>}
            </span>
          </div>
        </section>

        <section aria-labelledby="security" className={`${cardClass} gap-1`}>
          <h2 id="security" className={sectionTitleClass}>
            {t.security}
          </h2>
          <div className={settingRowClass}>
            <span className={settingLabelClass}>{t.password}</span>
            <span className={`${value} font-semibold tracking-widest`} aria-hidden="true">
              ••••••••
            </span>
            <PasswordDialog t={t} common={common} own={[member.name, member.email]} />
          </div>
          <div className={settingRowClass}>
            <span className={settingLabelClass}>{common.signOut}</span>
            <span className={value}>
              <span className={hint}>{t.signOutHere}</span>
            </span>
            <form action={signOut}>
              <SubmitButton className={smallButtonClass}>{common.signOut}</SubmitButton>
            </form>
          </div>
        </section>

        <section aria-labelledby="devices" className={`${cardClass} gap-1`}>
          <div className={`${cardHeaderClass} flex-wrap`}>
            <h2 id="devices" className={sectionTitleClass}>
              {t.devices.title}
            </h2>
            {sessions.length > 1 && (
              <form action={signOutOthers}>
                <SubmitButton className={secondaryButtonClass}>{t.devices.signOutOthers}</SubmitButton>
              </form>
            )}
          </div>
          <ul>
            {sessions.map((session) => {
              const { browser, system } = deviceName(session.userAgent);
              const name =
                browser && system ? t.devices.on.replace("{browser}", browser).replace("{system}", system) : (browser ?? system ?? t.devices.unknown);
              return (
                <li key={session.id} className={settingRowClass}>
                  <span className={`${settingLabelClass} font-semibold text-ink`}>{name}</span>
                  <span className={value}>
                    {session.current ? t.devices.activeNow : t.devices.lastActive.replace("{date}", date(session.lastActive))}
                    <span className={hint}>{t.devices.signedIn.replace("{date}", date(session.createdAt))}</span>
                  </span>
                  {session.current ? (
                    <span className={statusTagClass("connected")}>{t.devices.thisDevice}</span>
                  ) : (
                    <form action={endSession.bind(null, session.id)}>
                      <SubmitButton className={smallButtonClass}>{t.devices.signOut}</SubmitButton>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="pt-2 text-sm text-muted">{t.devices.note}</p>
        </section>

        <section className={cardClass}>
          <Preferences t={t} common={common} locale={member.locale} theme={member.theme} />
        </section>

        <section className={cardClass}>
          <AccessibilityPreferences t={t} common={common} motion={member.motion} shortcuts={member.shortcuts} />
        </section>

        {/* At the very end, its own card: what it does, then the button, or why it can't be done yet. */}
        <section aria-labelledby="delete-account" className={`${cardClass} gap-1`}>
          <div className={`${cardHeaderClass} flex-wrap`}>
            <span className="flex min-w-0 flex-col gap-0.5">
              <h2 id="delete-account" className={sectionTitleClass}>
                {t.deleteAccount.title}
              </h2>
              <span className="text-sm text-muted">{t.deleteAccount.hint}</span>
            </span>
            {!refusal && <DeleteAccountDialog t={t} common={common} />}
          </div>
          {refusal && (
            <p className="pt-2 text-sm text-muted">
              {refusal.kind === "lastAdmin" ? t.deleteAccount.lastAdmin : t.deleteAccount.onlyOwner.replace("{companies}", refusal.companies.join(", "))}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
