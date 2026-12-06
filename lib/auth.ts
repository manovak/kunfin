import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isCurrency, type Currency } from "@/lib/currency";
import { isLocale, setTimeZone, type Locale } from "@/lib/i18n/locale";
import { getOrganization } from "@/lib/organization";
import { canEdit, canOwn, roleIn, type Role } from "@/lib/roles";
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

// The signed-in user from the verified login token, or null. Cached for the current request.
export const getSession = cache(async (): Promise<{ id: string; email: string } | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return null;
  return { id: data.claims.sub, email: data.claims.email ?? "" };
});

// The signed-in user's member row, or null when the account was never given access or was removed.
export const getMember = cache(async (): Promise<Member | null> => {
  const session = await getSession();
  if (!session) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("member")
    .select("display_name, locale, theme, display_currency, is_admin, removed_at, getting_started_hidden_at, motion, shortcuts")
    .eq("user_id", session.id)
    .maybeSingle();
  if (error) throw error;
  if (!data || data.removed_at) return null;
  const organization = await getOrganization();
  setTimeZone(organization.timeZone); // "today" for the rest of this request (lib/i18n/locale.ts)
  let role: Role | null = data.is_admin ? "owner" : null;
  if (!role && organization.id) {
    const { data: membership, error: roleError } = await supabase
      .from("membership")
      .select("role")
      .eq("user_id", session.id)
      .eq("organization_id", organization.id)
      .maybeSingle();
    if (roleError) throw roleError;
    role = roleIn(false, membership?.role);
  }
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

// Where you are signed in (Settings → My account): your own sign-ins, this one first, then by last use. Read through
// my_sessions(), as the app's key can't read Supabase's auth tables.
export async function listMySessions(): Promise<{ id: string; userAgent: string | null; createdAt: string; lastActive: string; current: boolean }[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_sessions");
  if (error) throw error;
  return data.map((s) => ({ id: s.id, userAgent: s.user_agent, createdAt: s.created_at, lastActive: s.last_active, current: s.current }));
}

// A new copy's first sign-in: while there are no members at all, the signed-in person becomes its administrator
// (claim_first_owner; public sign-up is off, so only an account made in the Supabase dashboard gets this far).
// false once there is any member: access is then given by an administrator or an owner.
export async function claimFirstOwner(): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("claim_first_owner");
  if (error) throw error;
  return data === true;
}

// Every page and server action calls this first; proxy.ts alone is not enough protection.
export async function requireMember(): Promise<Member> {
  const member = await getMember();
  if (member) return member;
  redirect((await getSession()) ? "/no-access" : "/login");
}

// The work in a company (leases, bills, costs, maintenance, reminders, documents): owners and editors. Viewers are
// sent to the start page; the database refuses them too.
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
  const supabase = await createClient();
  const owned = supabase.from("membership").select("organization_id").eq("user_id", member.id).eq("role", "owner");
  const { data, error } = await (organizationId ? owned.eq("organization_id", organizationId) : owned).limit(1);
  if (error) throw error;
  if (data.length === 0) redirect("/");
  return member;
}

// What you may do in at least one of your companies, as the database's can_own_somewhere and can_edit_somewhere ask:
// owns, an administrator or an owner of one; edits, that or an editor of one. Settings shows its tabs by it, so they
// don't depend on the company you came from. Cached for the request.
export const getReach = cache(async (): Promise<{ owns: boolean; edits: boolean }> => {
  const member = await getMember();
  if (!member) return { owns: false, edits: false };
  if (member.isAdmin) return { owns: true, edits: true };
  const supabase = await createClient();
  const { data, error } = await supabase.from("membership").select("role").eq("user_id", member.id);
  if (error) throw error;
  return { owns: data.some((r) => r.role === "owner"), edits: data.some((r) => r.role === "owner" || r.role === "editor") };
});

// Settings → Suppliers (shared by every company): an editor or owner of any company adds suppliers, an owner of any
// company changes them (the database checks the same). Others are sent to the start page.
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
