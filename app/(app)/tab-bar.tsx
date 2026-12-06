import { BuildingIcon, HomeIcon, SettingsIcon, WrenchIcon } from "@/components/icons";
import type { Messages } from "@/lib/i18n/en";
import { NavLink } from "./nav-link";

const tabLink = "relative flex min-h-12 flex-col items-center justify-center gap-0.5 text-xs";
// The current tab: ink text and a short cobalt bar along the top edge.
const tabActive = "font-semibold text-ink before:absolute before:top-0 before:h-0.5 before:w-8 before:rounded-full before:bg-brand";
const tabIdle = "text-muted";

// The phone's tab bar at the bottom (no sidebar there): Dashboard, Properties, Settings, of the company you are in (base:
// its address, /c/<slug>; Settings itself is at /settings/… for every company). Shared by the app's layout and Settings' own.
export function TabBar({ t, base }: { t: Messages; base: string }) {
  return (
    <nav
      aria-label={t.nav.main}
      className="fixed inset-x-0 bottom-0 grid grid-cols-4 border-t border-line bg-surface px-3 pb-[max(0.625rem,env(safe-area-inset-bottom))] md:hidden"
    >
      <NavLink href={base} exact className={tabLink} activeClassName={tabActive} inactiveClassName={tabIdle}>
        <HomeIcon />
        {t.common.home}
      </NavLink>
      <NavLink href={`${base}/properties`} also="/properties" className={tabLink} activeClassName={tabActive} inactiveClassName={tabIdle}>
        <BuildingIcon />
        {t.nav.properties}
      </NavLink>
      <NavLink href={`${base}/contractors`} className={tabLink} activeClassName={tabActive} inactiveClassName={tabIdle}>
        <WrenchIcon />
        {t.nav.contractors}
      </NavLink>
      <NavLink href={`${base}/settings`} also="/settings" className={tabLink} activeClassName={tabActive} inactiveClassName={tabIdle}>
        <SettingsIcon />
        {t.common.settings}
      </NavLink>
    </nav>
  );
}
