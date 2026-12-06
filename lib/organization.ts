import { cookies, headers } from "next/headers";
import { cache } from "react";
import { byName, companyPath, SETTINGS_COMPANY_COOKIE } from "@/lib/addresses";
import { DEFAULT_TIME_ZONE, isTimeZone } from "@/lib/i18n/locale";
import { createClient } from "@/lib/supabase/server";

// id: the company's ("" when you are in none); slug: its web name (/c/<slug>); timeZone: its time zone (Settings →
// General), or Europe/Stockholm until an owner picks one. named: the address names it (/c/<slug>/… or a property's
// pages); missing: the address names a company you can't see (or none by that name).
export type Organization = { id: string; name: string; slug: string; logoPath: string | null; timeZone: string; named: boolean; missing: boolean };

const FIELDS = "id, name, slug, logo_path, time_zone, created_at, archived_at";
type Row = { id: string; name: string | null; slug: string; logo_path: string | null; time_zone: string | null; created_at: string; archived_at: string | null };

// A company's name as shown: saved in its Edit (Settings → Companies), or the ORG_NAME setting until one is.
export const shownName = (row: { name: string | null }) => row.name ?? process.env.ORG_NAME ?? "";

// Your companies, alphabetically, archived ones too (Row Level Security limits the read to them): the rail's order (the
// active ones) and, after the one you used last (proxy.ts), the one you start in (the first active one).
export const listOrganizations = cache(async (): Promise<Row[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("organization").select(FIELDS);
  if (error) throw error;
  return data.sort(byName(process.env.ORG_NAME));
});

// The active companies whose properties you may add and change (Settings → Properties): every one for an
// administrator, else the ones you own; alphabetically.
export const listOwnedOrganizations = cache(async (userId: string, isAdmin: boolean): Promise<Row[]> => {
  const active = (await listOrganizations()).filter((o) => !o.archived_at);
  if (isAdmin) return active;
  const supabase = await createClient();
  const { data, error } = await supabase.from("membership").select("organization_id").eq("user_id", userId).eq("role", "owner");
  if (error) throw error;
  return active.filter((o) => data.some((m) => m.organization_id === o.id));
});

// The company this request is about (proxy.ts tells): the one its address names, /c/<slug>/…, or a property's own on
// its pages; in Settings (one address for every company) the active one you came from; otherwise the first of yours
// alphabetically. Callers run requireMember() first.
export const getOrganization = cache(async (): Promise<Organization> => {
  const request = await headers();
  const cameFrom = (await cookies()).get(SETTINGS_COMPANY_COOKIE)?.value;
  const slug = request.get("x-company");
  const propertyId = request.get("x-property");
  const supabase = await createClient();
  let row: Row | null = null;
  if (slug) {
    const { data, error } = await supabase.from("organization").select(FIELDS).eq("slug", slug).maybeSingle();
    if (error) throw error;
    row = data;
  } else if (propertyId) {
    const { data: property, error } = await supabase.from("property").select("organization_id").eq("id", propertyId).maybeSingle();
    if (error) throw error;
    row = (await listOrganizations()).find((o) => o.id === property?.organization_id) ?? null;
  }
  const named = row !== null;
  const active = (await listOrganizations()).filter((o) => !o.archived_at);
  row ??= (!slug && !propertyId && active.find((o) => o.slug === cameFrom)) || active[0] || null;
  const zone = row?.time_zone;
  return {
    id: row?.id ?? "",
    name: row ? shownName(row) : (process.env.ORG_NAME ?? ""),
    slug: row?.slug ?? "",
    logoPath: row?.logo_path ?? null,
    timeZone: isTimeZone(zone) ? zone : DEFAULT_TIME_ZONE,
    named,
    missing: Boolean(slug) && !named,
  };
});

export { companyPath } from "@/lib/addresses";

// The address this request came in on (proxy.ts), path and query: to send a bare /settings/… to its company's.
export const requestPath = async () => (await headers()).get("x-path") ?? "/";

// Where the page loads the logo from (/logo checks the login, for the company in its address); a new logo gets a new
// address, so none is reused.
export const logoSrc = (organization: { slug: string; logoPath: string | null }) =>
  organization.logoPath ? `${companyPath(organization, "/logo")}?v=${encodeURIComponent(organization.logoPath)}` : null;
