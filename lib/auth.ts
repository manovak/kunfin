import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { allows, roleIn as companyRole, type Actor } from "@/lib/data/access";
import { listSessions, sessionFrom } from "@/lib/data/auth";
import { ownedCompanyIds } from "@/lib/data/companies";
import { memberRow, reach } from "@/lib/data/me";
import { isSetUp } from "@/lib/data/setup";
import { isCurrency, type Currency } from "@/lib/currency";
import { isLocale, setTimeZone, type Locale } from "@/lib/i18n/locale";
import { getOrganization } from "@/lib/organization";
import { canEdit, canOwn, type Role } from "@/lib/roles";
import { isMotion, isTheme, type Motion, type Theme } from "@/lib/validate";

// role: in the company the app shows (organizationId); an administrator is an owner everywhere, and someone without a
// role there (or in no company yet) sees nothing in it, as a viewer.
export type Member = {
  id: string;
  email: string;
  name: string;
  isAdmin: boolean;
  role: Role;
  organizationId: string;
  locale: Locale;
  theme: Theme;
  displayCurrency: Currency; // what the Dashboard shows their amounts in
  gettingStartedHidden: boolean; // they hid the Dashboard's Get started card (lib/getting-started.ts)
  motion: Motion; // Settings → My account → Accessibility
  shortcuts: boolean; // single-key shortcuts ("/" opens Search) on
};

// The signed-in person from this request's session cookie (lib/data/auth.ts), or null. token: this device's session.
// No one before setup is done (no database yet, or no administrator), so the setup wizard's pages render without one.
// Cached for the current request.
export const getSession = cache(async (): Promise<{ id: string; email: string; token: string } | null> => {
  if (!(await isSetUp())) return null;
  // The cookies as this render sees them: after a server action that replaced the session (turning on two-step
  // sign-in does), cookies() already has the new one while the request's own headers still carry the old.
  const request = new Headers(await headers());
  request.set("cookie", (await cookies()).toString());
  const session = await sessionFrom(request);
  return session ? { id: session.userId, email: session.email, token: session.token } : null;
});

// The signed-in person as lib/data's functions take them (the door checks their role for each row).
export async function getActor(): Promise<Actor | null> {
  const session = await getSession();
  return session ? { userId: session.id } : null;
}

// The signed-in user's member row, or null when the account was never given access or was removed.
export const getMember = cache(async (): Promise<Member | null> => {
  const session = await getSession();
  if (!session) return null;
  const actor = { userId: session.id };
  const data = await memberRow(actor);
  if (!data) return null;
  const organization = await getOrganization();
  setTimeZone(organization.timeZone); // "today" for the rest of this request (lib/i18n/locale.ts)
  const role = organization.id ? await companyRole(actor, organization.id) : data.is_admin ? "owner" : null;
  return {
    id: session.id,
    email: session.email,
    name: data.display_name,
    isAdmin: data.is_admin,
    role: role ?? "viewer",
    organizationId: organization.id,
    locale: isLocale(data.locale) ? data.locale : "en",
    theme: isTheme(data.theme) ? data.theme : "system",
    displayCurrency: isCurrency(data.display_currency) ? data.display_currency : "EUR",
    gettingStartedHidden: data.getting_started_hidden_at !== null,
    motion: isMotion(data.motion) ? data.motion : "system",
    shortcuts: data.shortcuts,
  };
});

// Where you are signed in (Settings → My account): this device first, then by last use.
export async function listMySessions(): Promise<{ id: string; userAgent: string | null; createdAt: string; lastActive: string; current: boolean }[]> {
  const session = await getSession();
  if (!session) return [];
  const sessions = await listSessions(session.id, session.token);
  return sessions.map((s) => ({ ...s, createdAt: s.createdAt.toISOString(), lastActive: s.lastActive.toISOString() }));
}

// Every page and server action calls this first; proxy.ts alone is not enough protection.
export async function requireMember(): Promise<Member> {
  const member = await getMember();
  if (member) return member;
  redirect((await getSession()) ? "/no-access" : "/login");
}

// The work in a company (leases, bills, costs, maintenance, reminders, documents): owners and editors. Viewers are
// sent to the start page; lib/data refuses them too.
export async function requireEditor(): Promise<Member> {
  const member = await requireMember();
  if (!canEdit(member)) redirect("/");
  return member;
}

// Owner-only pages and actions (properties, the company's settings and people). Others are sent to the start page.
export async function requireOwner(): Promise<Member> {
  const member = await requireMember();
  if (!canOwn(member)) redirect("/");
  return member;
}

// A property's own changes from a page about any company (Settings → Properties lists every company you own): an
// administrator, or an owner of that company (without one: of any company). Others are sent to the start page.
export async function requireOwnerOf(organizationId?: string): Promise<Member> {
  const member = await requireMember();
  if (member.isAdmin) return member;
  const actor = { userId: member.id };
  const owns = organizationId ? allows(await companyRole(actor, organizationId), "own") : (await ownedCompanyIds(actor)).length > 0;
  if (!owns) redirect("/");
  return member;
}

// What you may do in at least one of your companies: owns, an administrator or an owner of one; edits, that or an
// editor of one. Settings shows its tabs by it, so they don't depend on the company you came from. Cached for the
// request.
export const getReach = cache(async (): Promise<{ owns: boolean; edits: boolean }> => {
  const member = await getMember();
  if (!member) return { owns: false, edits: false };
  return reach({ userId: member.id });
});

// Settings → Suppliers (shared by every company): an editor or owner of any company adds suppliers, an owner of any
// company changes them (lib/data checks the same). Others are sent to the start page.
export async function requireEditorSomewhere(): Promise<Member> {
  const member = await requireMember();
  if (!(await getReach()).edits) redirect("/");
  return member;
}

// Administrators only (making companies, backup and restore of the whole app). Others are sent to the start page.
export async function requireAdmin(): Promise<Member> {
  const member = await requireMember();
  if (!member.isAdmin) redirect("/");
  return member;
}
