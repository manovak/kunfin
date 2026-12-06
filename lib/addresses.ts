// A company's address (docs/roadmap.md, several companies): /c/<slug>/… is the page at /… for that company (Home,
// Properties, Help, Settings); a property's pages, /properties/<id>/…, belong to the property's own company.

const COMPANY_PATH = /^\/c\/([a-z0-9-]{1,60})(\/.*)?$/;
const PROPERTY_PATH = /^\/properties\/([0-9a-f-]{36})(?:\/|$)/;

// What an address names: the company's slug and the page under it, or the property whose company it is.
export function readAddress(pathname: string): { slug: string; page: string } | { propertyId: string } | null {
  const company = COMPANY_PATH.exec(pathname);
  if (company) return { slug: company[1], page: company[2] ?? "/" };
  const property = PROPERTY_PATH.exec(pathname);
  return property ? { propertyId: property[1] } : null;
}

// A company's page asked for without its company (/, /help/…, /properties, /reminders/done, /contractors/…: a bookmark, a
// link between how-tos (wiki/), or
// where sign-in and the app's own redirects send you): proxy.ts sends it to the first active company's. Settings is not
// one: it has one address for every company (isSettingsPage).
export const isBareCompanyPage = (pathname: string) =>
  ["/", "/help", "/properties", "/reminders/done", "/contractors"].includes(pathname) || pathname.startsWith("/contractors/") || pathname.startsWith("/help/");

// Settings is the same for every company: /settings/…. A company's /c/<slug>/settings/… (the app's links to it) goes
// there, and the company it came from is kept in SETTINGS_COMPANY_COOKIE for "‹ Back to <company>" (lib/organization.ts).
export const isSettingsPage = (page: string) => page === "/settings" || page.startsWith("/settings/");
export const SETTINGS_COMPANY_COOKIE = "settings-company";
// Who last used which company ("<user id>:<slug>"), so proxy.ts saves member.last_company_id only when it changes.
export const LAST_COMPANY_COOKIE = "last-company";
// The page Help was opened from (components/help-link.tsx), for Help's "‹ Back to …" and Send feedback.
export const HELP_FROM_COOKIE = "help-from";
export const isSlug = (value: string | null | undefined): value is string => typeof value === "string" && /^[a-z0-9-]{1,60}$/.test(value);

// Companies alphabetically by the name shown (fallback: the ORG_NAME setting while one has no name saved), then by id.
export const byName =
  (fallback = "") =>
  (a: { id: string; name: string | null }, b: { id: string; name: string | null }) =>
    (a.name ?? fallback).localeCompare(b.name ?? fallback) || a.id.localeCompare(b.id);

// A page of a company: companyPath({ slug: "example-estate" }, "/settings/members") → /c/example-estate/settings/members.
export const companyPath = (organization: { slug: string }, path = "/") => `/c/${organization.slug}${path === "/" ? "" : path}`;
