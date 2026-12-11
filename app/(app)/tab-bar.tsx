import { BuildingIcon, HomeIcon, UserIcon, UsersIcon, WrenchIcon } from "@/components/icons";
import { Avatar, roleName, YouMenuItems } from "@/components/you-menu";
import { YouTab } from "@/components/you-tab";
import type { Member } from "@/lib/auth";
import type { Messages } from "@/lib/i18n/en";
import { menuRuleClass, sideMenuClass } from "@/lib/ui";
import { NavLink } from "./nav-link";

// A long name (Croatian's Nadzorna ploča) takes two centred lines in its fifth of a phone.
const tabLink = "relative flex min-h-12 flex-col items-center justify-center gap-0.5 text-center text-xs leading-tight";
// The current tab: ink text and a short cobalt bar along the top edge.
const tabActive = "font-semibold text-ink before:absolute before:top-0 before:h-0.5 before:w-8 before:rounded-full before:bg-brand";
const tabIdle = "text-muted";

// The phone's tab bar at the bottom (no sidebar there): Dashboard, Properties, Tenants, Contractors of the company you are in
// (base: its address, /c/<slug>), and You: your menu as a sheet from the bottom, as the sidebar's name card opens it
// (Settings there is the list of Settings' tabs, /settings). Shared by the app's layout, Settings' and Help's.
export function TabBar({ t, base, member }: { t: Messages; base: string; member: Member }) {
  return (
    <nav
      aria-label={t.nav.main}
      className="fixed inset-x-0 bottom-0 grid grid-cols-5 border-t border-line bg-surface px-3 pb-[max(0.625rem,env(safe-area-inset-bottom))] md:hidden"
    >
      <NavLink href={base} exact className={tabLink} activeClassName={tabActive} inactiveClassName={tabIdle}>
        <HomeIcon />
        {t.common.home}
      </NavLink>
      <NavLink href={`${base}/properties`} also="/properties" className={tabLink} activeClassName={tabActive} inactiveClassName={tabIdle}>
        <BuildingIcon />
        {t.nav.properties}
      </NavLink>
      <NavLink href={`${base}/tenants`} className={tabLink} activeClassName={tabActive} inactiveClassName={tabIdle}>
        <UsersIcon />
        {t.nav.tenants}
      </NavLink>
      <NavLink href={`${base}/contractors`} className={tabLink} activeClassName={tabActive} inactiveClassName={tabIdle}>
        <WrenchIcon />
        {t.nav.contractors}
      </NavLink>
      <YouTab
        label={t.nav.you}
        icon={<UserIcon />}
        className={`${tabLink} cursor-pointer`}
        activeClassName={tabActive}
        inactiveClassName={tabIdle}
        sheetClassName={`you-sheet rounded-b-none ${sideMenuClass} backdrop:bg-shade/50`}
      >
        <div className="flex items-center gap-3 px-3 py-2">
          <Avatar member={member} />
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="truncate text-sm font-semibold">{member.name || member.email}</span>
            <span className="truncate text-xs text-muted">{roleName(t, member)}</span>
          </span>
        </div>
        <hr className={menuRuleClass} />
        <div aria-label={t.nav.yourMenu} role="group" className="flex flex-col gap-0.5">
          <YouMenuItems t={t} base={base} settingsHref="/settings" big />
        </div>
      </YouTab>
    </nav>
  );
}
