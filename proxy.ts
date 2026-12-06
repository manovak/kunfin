import { NextResponse, type NextRequest } from "next/server";
import { byName, companyPath, isBareCompanyPage, isSettingsPage, LAST_COMPANY_COOKIE, readAddress, SETTINGS_COMPANY_COOKIE } from "@/lib/addresses";
import { sessionWithCookies } from "@/lib/data/auth";
import { lastCompanyId, listCompanies, rememberCompany } from "@/lib/data/companies";
import { isSetUp } from "@/lib/data/setup";

const PUBLIC_PATHS = ["/login"];

// The Content Security Policy, with a fresh nonce per request: only scripts that carry it run (Next.js adds it to its
// own scripts; 'strict-dynamic' lets those load the rest). The browser talks to this site only, and to Supabase while
// the screens that still use it are moved (uploads, the document viewer, the backup, property photos; its address is
// left out when it isn't set). Styles stay 'unsafe-inline': a nonce there would block Next's own style tags.
function contentSecurityPolicy(nonce: string) {
  const dev = process.env.NODE_ENV === "development"; // React uses eval for debugging in development only
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ? ` ${new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin}` : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data:${supabase}`, // property photos come from a signed storage link
    "font-src 'self'",
    `connect-src 'self'${supabase}`,
    `frame-src 'self'${supabase}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ].join("; ");
}

// Checks the sign-in on every request (and moves a used session's end on) and sends signed-out visitors to /login;
// sets the CSP (see above). Pages and actions still check access themselves (lib/auth.ts). Tells the page which company
// the address names (x-company: its slug, x-property: the property's id; lib/organization.ts) and the address itself
// (x-path).
export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = contentSecurityPolicy(nonce);
  const { pathname, search } = request.nextUrl;
  const address = readAddress(pathname); // /c/<slug>/… is the page at /… for that company (lib/addresses.ts)
  // A new copy (no administrator yet, or no database) has one page, the setup wizard (app/setup): every address goes
  // there, before any sign-in is asked for.
  if (!(await isSetUp())) {
    if (pathname !== "/setup") {
      const setup = request.nextUrl.clone();
      setup.pathname = "/setup";
      setup.search = "";
      return NextResponse.redirect(setup);
    }
    const headers = new Headers(request.headers);
    headers.set("Content-Security-Policy", csp);
    const response = NextResponse.next({ request: { headers } });
    response.headers.set("Content-Security-Policy", csp);
    return response;
  }
  const { session, setCookies } = await sessionWithCookies(request.headers);
  // A moved-on session's cookie goes back with whatever this answers.
  const withSession = (response: NextResponse) => {
    setCookies.forEach((cookie) => response.headers.append("set-cookie", cookie));
    return response;
  };
  const forward = () => {
    const headers = new Headers(request.headers);
    // Next.js reads the nonce from the request's CSP header while rendering.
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

  // An invite link (/join/<secret>), a sign-in link (/reset/<secret>, a new password) and a calendar link
  // (/cal/<secret>.ics, read by calendar apps that can't sign in) open signed out: the page or route checks the secret.
  const secretLink = ["/join/", "/reset/", "/cal/"].some((prefix) => pathname.startsWith(prefix));
  if (!session && !PUBLIC_PATHS.includes(pathname) && !secretLink) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    return NextResponse.redirect(loginUrl);
  }
  const actor = session ? { userId: session.userId } : null;
  // A company's Settings link (/c/<slug>/settings/…) goes to Settings' one address, remembering the company it came
  // from ("‹ Back to <company>"; lib/organization.ts). A 307, so a form posted there by an older page still arrives.
  if (actor && address && "slug" in address && isSettingsPage(address.page)) {
    const target = request.nextUrl.clone();
    target.pathname = address.page;
    const moved = withSession(NextResponse.redirect(target));
    moved.cookies.set(SETTINGS_COMPANY_COOKIE, address.slug, { path: "/", httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:" });
    return moved;
  }
  // A company's page without its company (/, /help: sign-in and the app's own redirects land here) goes to the
  // company you used last (member.last_company_id), else the first active one alphabetically, as a real redirect: a
  // server action's redirect is fetched in the background and follows only these (a page's own redirect there would
  // leave a blank page).
  if (actor && isBareCompanyPage(pathname)) {
    const [companies, last] = await Promise.all([listCompanies(actor), lastCompanyId(actor)]);
    const active = companies.filter((c) => !c.archived_at).sort(byName(process.env.ORG_NAME));
    const first = active.find((c) => c.id === last) ?? active[0];
    if (first) {
      const target = request.nextUrl.clone();
      target.pathname = companyPath(first, pathname);
      return withSession(NextResponse.redirect(target));
    }
  }
  const response = withSession(forward());
  // Opening a company's page makes it the one you used last. Written only when it changes (the cookie remembers who
  // and which, so not every request writes), and never for a page the browser fetches ahead (the company rail's links).
  const prefetch = request.headers.has("next-router-prefetch") || /prefetch/i.test(request.headers.get("sec-purpose") ?? request.headers.get("purpose") ?? "");
  if (actor && address && "slug" in address && !prefetch) {
    const seen = `${actor.userId}:${address.slug}`;
    if (request.cookies.get(LAST_COMPANY_COOKIE)?.value !== seen && (await rememberCompany(actor, address.slug))) {
      response.cookies.set(LAST_COMPANY_COOKIE, seen, { path: "/", httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:" });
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
