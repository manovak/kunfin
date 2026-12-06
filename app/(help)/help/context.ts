import { cookies, headers } from "next/headers";
import { cache } from "react";
import { APP_NAME, APP_VERSION } from "@/lib/about";
import { HELP_FROM_COOKIE, readAddress } from "@/lib/addresses";
import { requireMember, type Member } from "@/lib/auth";
import { deviceName } from "@/lib/devices";
import { deviceLabel, firstName } from "@/lib/feedback";
import { helpIndex, readHelp } from "@/lib/help";
import { messages } from "@/lib/i18n";
import type { Messages } from "@/lib/i18n/en";
import { languageNames } from "@/lib/i18n/locale";
import { companyPath, getOrganization, type Organization } from "@/lib/organization";
import { getProperty } from "@/lib/properties";

// What the app calls the page at an address ("Bills · Ilica 5", "Dashboard", "Settings"), for "‹ Back to …" and Send
// feedback; null for one it doesn't name, or anything that isn't a path of the app (it comes from a cookie or the browser).
export async function pageName(path: string, t: Messages): Promise<string | null> {
  if (!/^\/(?![/\\])[^\s\\?#]{0,199}$/.test(path) || path.endsWith("/help") || path.includes("/help/")) return null;
  const property = /^\/properties\/([0-9a-f-]{36})(?:\/([a-z-]+))?/.exec(path);
  if (property) {
    const found = await getProperty(property[1]);
    if (!found) return null;
    const tab = property[2] && property[2] in t.property.tabs ? t.property.tabs[property[2] as keyof Messages["property"]["tabs"]] : null;
    return tab ? `${tab} · ${found.street}` : found.street;
  }
  // A Settings tab by its name (Members); Settings itself, or a page under a tab, as Settings.
  const settings = /^\/settings\/([a-z-]+)$/.exec(path)?.[1];
  if (settings && settings in t.settings.sections) return t.settings.sections[settings as keyof Messages["settings"]["sections"]];
  if (path === "/settings" || path.startsWith("/settings/")) return t.common.settings;
  const address = readAddress(path);
  if (!address || !("slug" in address)) return null;
  if (address.page.startsWith("/contractors")) return t.nav.contractors;
  if (address.page === "/properties") return t.nav.properties;
  return address.page === "/" ? t.common.home : null;
}

// Send feedback's tags after the page: the version, the language, the device and the first name.
export async function feedbackAbout(member: Member): Promise<string[]> {
  const device = deviceLabel(deviceName((await headers()).get("user-agent")));
  return [APP_VERSION, languageNames[member.locale], device, firstName(member.name)].filter((tag): tag is string => !!tag);
}

// Where "‹ Back to …" goes and what it says: the page Help was opened from (HELP_FROM_COOKIE, set by
// components/help-link.tsx), by its name (pageName); else the company, as Settings does. page: that path and name: what
// it is called, for Send feedback (none when Help was opened another way).
async function backTo(organization: Organization, t: Messages): Promise<{ href: string; label: string; page: string | null; name: string | null }> {
  const company = { href: companyPath(organization), label: t.settings.back.replace("{name}", organization.name || APP_NAME), page: null, name: null };
  const raw = (await cookies()).get(HELP_FROM_COOKIE)?.value;
  let path: string;
  try {
    path = raw ? decodeURIComponent(raw) : "";
  } catch {
    return company; // not a path we wrote
  }
  const name = await pageName(path, t);
  return name ? { href: path, label: t.settings.back.replace("{name}", name), page: path, name } : company;
}

// What every Help page needs, once per request: who, in which language, the company, the how-tos (and their search
// index), "‹ Back to …", and Send feedback's tags.
export const getHelpContext = cache(async () => {
  const member = await requireMember();
  const t = messages(member.locale);
  const organization = await getOrganization();
  const back = await backTo(organization, t);
  const topics = readHelp(member.locale);
  // Send feedback's tags: the page by its name ("Bills · Cedrova 7"; the email gets its path), then these.
  const about = await feedbackAbout(member);
  return {
    member,
    t,
    organization,
    base: companyPath(organization),
    topics,
    entries: helpIndex(topics),
    back,
    feedback: { page: back.page, sentWith: back.name ? [back.name, ...about] : about, about },
  };
});
