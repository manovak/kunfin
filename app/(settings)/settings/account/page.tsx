import { signOut } from "@/app/actions";
import { LockedButton } from "@/components/dialog";
import { SubmitButton } from "@/components/form-parts";
import { deleteRefusal } from "@/lib/account";
import { isDemo } from "@/lib/demo";
import { listMySessions, requireMember } from "@/lib/auth";
import { deviceName } from "@/lib/devices";
import { messages } from "@/lib/i18n";
import { formatDate, todayIso } from "@/lib/i18n/locale";
import { listOrganizations, shownName } from "@/lib/organization";
import { isRole } from "@/lib/roles";
import { myRoles } from "@/lib/data/me";
import {
  cardClass,
  cardHeaderClass,
  dangerButtonClass,
  noteClass,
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
import { NewBackupCodes, TurnOffTwoStep, TurnOnTwoStep } from "./two-step";
import { twoStepOf } from "@/lib/data/auth";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.settings.sections.account);

// My account (draft B): one calm list, a row per thing. Profile, Sign-in & security, where you're signed in, then
// language and appearance, which save at once; Sign out at the bottom. Changing the name or the password opens a dialog.
export default async function AccountPage() {
  const member = await requireMember();
  const { settings: t, common } = messages(member.locale);
  const [sessions, all, mine] = await Promise.all([listMySessions(), listOrganizations(), myRoles({ userId: member.id })]);
  // Your role in each active company, A–Z ("Owner in Example Estate · Editor in Coastal Rentals"); an administrator's is
  // everything, everywhere. One kind of role keeps its own help line, several get one line for all.
  const roles = all
    .filter((o) => !o.archived_at)
    .flatMap((o) => {
      const role = mine.find((m) => m.organization_id === o.id)?.role;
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
  const demo = isDemo(); // the demo keeps its shared logins as they are (lib/data refuses these too)
  // Two-step sign-in: On with its backup codes left (red from 3 down), or Off, with who turned it off for them.
  const twoStep = await twoStepOf(member.id);
  const s = t.twoStepping;
  const lowOnCodes = twoStep.on && twoStep.codesLeft <= 3;
  const twoStepHint = twoStep.on
    ? lowOnCodes
      ? s.appHint
      : s.onHint.replace("{n}", String(twoStep.codesLeft))
    : twoStep.offBy && twoStep.offAt
      ? s.offBy.replace("{name}", twoStep.offBy).replace("{date}", date(twoStep.offAt.toISOString()))
      : t.twoStepHint;

  return (
    <div className="flex flex-col gap-5">
      <SettingsTitle t={t} section="account" />
      <div className="flex max-w-3xl flex-col gap-5">
        {demo && <p className={noteClass}>{common.demo.account}</p>}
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
            {demo ? <LockedButton label={common.edit} className={smallButtonClass} /> : <EmailDialog t={t} common={common} />}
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
            {demo ? <LockedButton label={t.change} className={smallButtonClass} /> : <PasswordDialog t={t} common={common} own={[member.name, member.email]} />}
          </div>
          <div className={settingRowClass}>
            <span className={settingLabelClass}>{t.twoStep}</span>
            {/* basis-48: with its two buttons the hint keeps its width, and on a phone the buttons go under it. */}
            <span className={`${value} basis-48 font-semibold`}>
              {twoStep.on ? s.on : t.off}
              <span className={hint}>{twoStepHint}</span>
              {lowOnCodes && <span className={`${hint} font-medium text-danger`}>{s.lowHint.replace("{n}", String(twoStep.codesLeft))}</span>}
            </span>
            {demo ? (
              <LockedButton label={s.turnOn} className={smallButtonClass} />
            ) : (
              <span className="flex flex-wrap gap-2">
                {/* Stays in place once it is on (its button hidden), so its window can still show the backup codes. */}
                <TurnOnTwoStep t={t} common={common} email={member.email} onlyAdmin={refusal?.kind === "lastAdmin"} hidden={twoStep.on} />
                {twoStep.on && (
                  <>
                    <NewBackupCodes t={t} common={common} email={member.email} />
                    <TurnOffTwoStep t={t} common={common} />
                  </>
                )}
              </span>
            )}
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
            {sessions.length > 1 && demo && <LockedButton label={t.devices.signOutOthers} className={secondaryButtonClass} />}
            {sessions.length > 1 && !demo && (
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
                  ) : demo ? (
                    <LockedButton label={t.devices.signOut} className={smallButtonClass} />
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
            {!refusal && (demo ? <LockedButton label={t.deleteAccount.title} className={dangerButtonClass} /> : <DeleteAccountDialog t={t} common={common} />)}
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
