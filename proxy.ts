import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { byName, companyPath, isBareCompanyPage, isSettingsPage, LAST_COMPANY_COOKIE, readAddress, SETTINGS_COMPANY_COOKIE } from "@/lib/addresses";
import type { Database } from "@/lib/supabase/database.types";
import { supabaseEnv } from "@/lib/supabase/env";

const PUBLIC_PATHS = ["/login"];

// The Content Security Policy, with a fresh nonce per request: only scripts that carry it run (Next.js adds it to its
// own scripts; 'strict-dynamic' lets those load the rest). The browser talks to this site and Supabase only (uploads,
// the document viewer, the backup, property photos). Styles stay 'unsafe-inline': a nonce there would block Next's own style tags.
function contentSecurityPolicy(nonce: string, supabaseUrl: string) {
  const dev = process.env.NODE_ENV === "development"; // React uses eval for debugging in development only
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: ${supabaseUrl}`, // property photos come from a signed storage link
    "font-src 'self'",
    `connect-src 'self' ${supabaseUrl}`,
    `frame-src 'self' ${supabaseUrl}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ].join("; ");
}

// Refreshes the login session on every request and sends signed-out visitors to /login; sets the CSP (see above).
// Pages and actions still check access themselves (lib/auth.ts). Tells the page which company the address names
// (x-company: its slug, x-property: the property's id; lib/organization.ts) and the address itself (x-path).
export async function proxy(request: NextRequest) {
  const { url, key } = supabaseEnv();
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = contentSecurityPolicy(nonce, new URL(url).origin);
  const { pathname, search } = request.nextUrl;
  const address = readAddress(pathname); // /c/<slug>/… is the page at /… for that company (lib/addresses.ts)
  // Next.js reads the nonce from the request's CSP header while rendering; rebuilt after the session cookies change.
  const forward = () => {
    const headers = new Headers(request.headers);
    headers.set("Content-Security-Policy", csp);
    headers.delete("x-company");
    headers.delete("x-property");
    headers.set("x-path", pathname + search);
    if (address && "propertyId" in address) headers.set("x-property", address.propertyId);
    if (!address || !("slug" in address)) return NextResponse.next({ request: { headers } });
    headers.set("x-company", address.slug);
    const target = request.nextUrl.clone();
    target.pathname = address.page;
    return NextResponse.rewrite(target, { request: { headers } });
  };
  let response = forward();
  const supabase = createServerClient<Database>(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet, headers) => {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = forward();
        // httpOnly: no script can read the session (the browser never needs it: data comes from the server).
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, { ...options, httpOnly: true }));
        // No-cache headers, so a CDN never hands one person's session cookie to someone else.
        Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value));
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  // An invite link (/join/<secret>), a sign-in link (/reset/<secret>, a new password) and a calendar link
  // (/cal/<secret>.ics, read by calendar apps that can't sign in) open signed out: the page or route checks the secret.
  const secretLink = ["/join/", "/reset/", "/cal/"].some((prefix) => request.nextUrl.pathname.startsWith(prefix));
  if (!data?.claims && !PUBLIC_PATHS.includes(request.nextUrl.pathname) && !secretLink) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    return NextResponse.redirect(loginUrl);
  }
  // A company's Settings link (/c/<slug>/settings/…) goes to Settings' one address, remembering the company it came
  // from ("‹ Back to <company>"; lib/organization.ts). A 307, so a form posted there by an older page still arrives.
  if (data?.claims && address && "slug" in address && isSettingsPage(address.page)) {
    const target = request.nextUrl.clone();
    target.pathname = address.page;
    const moved = NextResponse.redirect(target);
    response.cookies.getAll().forEach((cookie) => moved.cookies.set(cookie)); // a refreshed session goes along
    moved.cookies.set(SETTINGS_COMPANY_COOKIE, address.slug, { path: "/", httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:" });
    return moved;
  }
  // A company's page without its company (/, /help: sign-in and the app's own redirects land here) goes to the
  // company you used last (member.last_company_id), else the first active one alphabetically, as a real redirect: a
  // server action's redirect is fetched in the background and follows only these (a page's own redirect there would
  // leave a blank page).
  const userId = data?.claims?.sub;
  if (userId && isBareCompanyPage(pathname)) {
    const [{ data: companies }, { data: me }] = await Promise.all([
      supabase.from("organization").select("id, name, slug").is("archived_at", null),
      supabase.from("member").select("last_company_id").eq("user_id", userId).maybeSingle(),
    ]);
    const active = [...(companies ?? [])].sort(byName(process.env.ORG_NAME));
    const first = active.find((c) => c.id === me?.last_company_id) ?? active[0];
    if (first) {
      const target = request.nextUrl.clone();
      target.pathname = companyPath(first, pathname);
      const moved = NextResponse.redirect(target);
      response.cookies.getAll().forEach((cookie) => moved.cookies.set(cookie)); // a refreshed session goes along
      return moved;
    }
  }
  // Opening a company's page makes it the one you used last. Written only when it changes (the cookie remembers who
  // and which, so not every request writes), and never for a page the browser fetches ahead (the company rail's links).
  const prefetch = request.headers.has("next-router-prefetch") || /prefetch/i.test(request.headers.get("sec-purpose") ?? request.headers.get("purpose") ?? "");
  if (userId && address && "slug" in address && !prefetch) {
    const seen = `${userId}:${address.slug}`;
    if (request.cookies.get(LAST_COMPANY_COOKIE)?.value !== seen) {
      const { data: company } = await supabase.from("organization").select("id").eq("slug", address.slug).maybeSingle();
      const saved = company && !(await supabase.from("member").update({ last_company_id: company.id }).eq("user_id", userId)).error;
      if (saved) response.cookies.set(LAST_COMPANY_COOKIE, seen, { path: "/", httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:" });
    }
  }
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

// Skipped: Next's own static files, and the public artwork in public/ (the tab and home-screen icons, the Android
// manifest, and the logos and icons in brand/), which the sign-in page uses before anyone is signed in. Everything else goes through the check above.
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|favicon.svg|apple-touch-icon.png|site.webmanifest|brand/).*)"],
};
