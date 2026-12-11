import Link from "next/link";
import type { ReactNode } from "react";
import { NavLink } from "@/app/(app)/nav-link";
import {
  BriefcaseIcon,
  CalendarIcon,
  BuildingIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DatabaseIcon,
  InfoIcon,
  LayersIcon,
  PlugIcon,
  UserIcon,
  UsersIcon,
} from "@/components/icons";
import type { Messages } from "@/lib/i18n/en";
import { capsLabelClass, cardClass, listLinkClass, pageTitleClass, sideActiveClass, sideIdleClass, sideLinkClass } from "@/lib/ui";

type T = Messages["settings"];
export type Section = keyof T["sections"];
// getReach(): an owner, or an editor, of at least one company.
type Reach = { owns: boolean; edits: boolean };

// Settings' tabs: YOU for everyone, then APP: Suppliers for an editor of any company, the others for an owner of any
// company (getReach, as their pages check), Backup & Export for administrators, About for everyone. A group with nothing
// to show is left out.
const GROUPS: { group: keyof T["groups"]; sections: { key: Section; icon: ReactNode; need?: "owner" | "editor" | "admin" }[] }[] = [
  {
    group: "you",
    sections: [
      { key: "account", icon: <UserIcon /> },
      { key: "calendar", icon: <CalendarIcon /> },
      // Notifications is left out until kunfin sends email (placeholders hidden, review 5.12.2026); its page stays.
    ],
  },
  {
    group: "app",
    sections: [
      { key: "companies", icon: <LayersIcon />, need: "owner" },
      { key: "properties", icon: <BuildingIcon />, need: "owner" },
      { key: "suppliers", icon: <BriefcaseIcon />, need: "editor" },
      { key: "members", icon: <UsersIcon />, need: "owner" },
      { key: "integrations", icon: <PlugIcon />, need: "owner" },
      { key: "data", icon: <DatabaseIcon />, need: "admin" },
      { key: "about", icon: <InfoIcon /> }, // everyone: so a viewer's APP group holds About alone
    ],
  },
];

// Whether this person sees a tab: everyone, an owner or editor of any company (getReach), or an administrator.
const shows = (need: "owner" | "editor" | "admin" | undefined, reach: Reach, admin: boolean) =>
  !need || (need === "admin" ? admin : need === "owner" ? reach.owns : reach.edits);

// The tabs this person sees, in the menu's order (the app's search: app/(app)/search-actions.ts).
// Where the menu's Settings opens on a computer (components/you-menu.tsx): the first APP tab this person sees, as
// My account has its own line there (About for someone who owns and edits nothing: it is everyone's).
export const firstAppSection = (reach: Reach, admin: boolean): Section =>
  GROUPS[1].sections.find((s) => shows(s.need, reach, admin))?.key ?? "about";

export const settingsSections = (reach: Reach, admin: boolean): Section[] =>
  GROUPS.flatMap(({ sections }) => sections.filter((s) => shows(s.need, reach, admin)).map((s) => s.key));

// The menu: in the sidebar on a computer (the current tab a white pill), or as the Settings page's list on a phone,
// where each row opens its page.
export async function SettingsMenu({ t, reach, admin, list = false }: { t: T; reach: Reach; admin: boolean; list?: boolean }) {
  const base = "/settings";
  return GROUPS.map(({ group, sections: all }) => {
    const sections = all.filter((s) => shows(s.need, reach, admin));
    if (sections.length === 0) return null;
    return (
    <div key={group} className="flex flex-col gap-1">
      <h2 className={`${capsLabelClass} px-3.5 pb-1`}>{t.groups[group]}</h2>
      <div className={list ? `${cardClass} gap-0 p-2` : "flex flex-col gap-1"}>
        {sections.map(({ key, icon }) =>
          list ? (
            <Link key={key} href={`${base}/${key}`} className={listLinkClass}>
              <span className="text-brand">{icon}</span>
              <span className="flex-1">{t.sections[key]}</span>
              <span className="text-faint">
                <ChevronRightIcon />
              </span>
            </Link>
          ) : (
            <NavLink key={key} href={`${base}/${key}`} className={sideLinkClass} activeClassName={sideActiveClass} inactiveClassName={sideIdleClass}>
              {icon}
              {t.sections[key]}
            </NavLink>
          ),
        )}
      </div>
    </div>
    );
  });
}

// A Settings page's title and what it is for; on a phone "‹ Settings" above it goes back to the list.
export async function SettingsTitle({ t, section }: { t: T; section: Section }) {
  return (
    <header className="flex flex-col gap-1">
      <Link href="/settings" className="mb-2 inline-flex min-h-10 items-center gap-1 self-start text-sm text-muted md:hidden">
        <ChevronLeftIcon />
        {t.title}
      </Link>
      <h1 className={pageTitleClass}>{t.sections[section]}</h1>
      <p className="text-muted">{t.descriptions[section]}</p>
    </header>
  );
}
