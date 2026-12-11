import Link from "next/link";
import { signOut } from "@/app/actions";
import { HelpLink } from "@/components/help-link";
import { ChevronsUpDownIcon, HelpIcon, SettingsIcon, SignOutIcon, UserIcon } from "@/components/icons";
import { initials } from "@/components/company-tile";
import type { Member } from "@/lib/auth";
import type { Messages } from "@/lib/i18n/en";
import { avatarClass, menuItemClass, menuRuleClass, sideCardClass, sideMenuClass } from "@/lib/ui";

// Your role where you are: Administrator everywhere for an administrator, else this company's.
export const roleName = (t: Messages, member: Member) => (member.isAdmin ? t.settings.roles.admin : t.settings.roles[member.role]);

export const Avatar = ({ member }: { member: Member }) => (
  <span aria-hidden="true" className={avatarClass}>
    {initials(member.name || member.email)}
  </span>
);

// Your menu's lines (docs/ui.md, Sidebar): My account, Settings (settingsHref), Help & feedback, then Sign out (this
// device only, app/actions.ts). Each a menuItemClass row with its icon; big: 48 px rows, the phone's sheet.
export function YouMenuItems({ t, base, settingsHref, big = false }: { t: Messages; base: string; settingsHref: string; big?: boolean }) {
  const item = `${menuItemClass} gap-3 ${big ? "min-h-12" : ""}`;
  const icon = "flex text-muted";
  return (
    <>
      <Link href="/settings/account" className={item}>
        <span className={icon}>
          <UserIcon />
        </span>
        {t.settings.sections.account}
      </Link>
      <Link href={settingsHref} className={item}>
        <span className={icon}>
          <SettingsIcon />
        </span>
        {t.common.settings}
      </Link>
      <HelpLink href={`${base}/help`} className={item}>
        <span className={icon}>
          <HelpIcon />
        </span>
        {t.common.help}
      </HelpLink>
      <hr className={menuRuleClass} />
      <form action={signOut}>
        <button type="submit" className={`${item} cursor-pointer`}>
          <span className={icon}>
            <SignOutIcon />
          </span>
          {t.common.signOut}
        </button>
      </form>
    </>
  );
}

// Your name's card at the bottom of the sidebar: your initials, name and role, opening your menu above it (the browser's
// popover, you-menu in globals.css: as wide as the card). Settings opens the first APP tab you see (firstAppSection).
export function YouMenu({ t, member, base, settingsHref }: { t: Messages; member: Member; base: string; settingsHref: string }) {
  return (
    <>
      <button type="button" popoverTarget="you-menu" className={`${sideCardClass} you-menu-anchor`}>
        <Avatar member={member} />
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="truncate text-sm font-semibold">{member.name || member.email}</span>
          <span className="truncate text-xs text-muted">{roleName(t, member)}</span>
        </span>
        <span className="sr-only">, {t.nav.yourMenu}</span>
        <span aria-hidden="true" className="flex text-muted">
          <ChevronsUpDownIcon />
        </span>
      </button>
      <div id="you-menu" popover="auto" className={`you-menu ${sideMenuClass}`}>
        <nav aria-label={t.nav.yourMenu} className="flex flex-col gap-0.5">
          <YouMenuItems t={t} base={base} settingsHref={settingsHref} />
        </nav>
      </div>
    </>
  );
}
