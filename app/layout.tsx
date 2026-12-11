import type { Metadata } from "next";
import { headers } from "next/headers";
import { IBM_Plex_Sans } from "next/font/google";
import { AppSettings } from "@/components/app-settings";
import { APP_NAME } from "@/lib/about";
import { getMember } from "@/lib/auth";
import { isDemo } from "@/lib/demo";
import { browserLocale, messages } from "@/lib/i18n";
import { DEFAULT_TIME_ZONE } from "@/lib/i18n/locale";
import { getOrganization } from "@/lib/organization";
import { demoBannerClass, textLinkClass } from "@/lib/ui";
import { signOut } from "./actions";
import "./globals.css";

// latin-ext carries the Croatian letters (č, ć, đ, š, ž).
const plex = IBM_Plex_Sans({ variable: "--font-plex", weight: ["400", "500", "600", "700"], subsets: ["latin", "latin-ext"] });

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` }, // "Sign in · kunfin"; signed in, app/(app)/layout.tsx
  // The files in public/: the .ico for older browsers, the SVG (it follows a dark device by itself) for the rest.
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon.svg", type: "image/svg+xml" },
    ],
    apple: "/apple-touch-icon.png",
  },
  // Android's "Add to home screen": the name, the icons and that it opens like an app (public/site.webmanifest).
  manifest: "/site.webmanifest",
  description: "Private property management for owners.",
  // Private app on a public URL: keep it out of search engines.
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const member = await getMember();
  const locale = member?.locale ?? (await browserLocale());
  // The setup wizard keeps the device's look all the way through (a restored backup brings its person's own look,
  // which starts once kunfin opens). x-path: set by proxy.ts for a signed-in request.
  const onSetup = (await headers()).get("x-path")?.startsWith("/setup") === true;
  const theme = onSetup ? "system" : (member?.theme ?? "system");
  // The organization is for members only; screens outside the app (sign-in) don't show "today".
  const timeZone = member ? (await getOrganization()).timeZone : DEFAULT_TIME_ZONE;
  return (
    <html
      lang={locale}
      data-theme={theme === "system" ? undefined : theme}
      data-motion={member?.motion === "less" ? "less" : undefined}
      data-shortcuts={member?.shortcuts === false ? "off" : undefined}
      data-demo={isDemo() ? "" : undefined}
      className={`${plex.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <AppSettings locale={locale} common={messages(locale).common} timeZone={timeZone} demo={isDemo()}>
          {isDemo() && (
            <div className={demoBannerClass}>
              <p className="md:min-w-0 md:truncate">{messages(locale).common.demo.banner}</p>
              {/* Signed in: back to the sign-in page, to try another role. */}
              {member && (
                <form action={signOut}>
                  <button type="submit" className={textLinkClass}>
                    {messages(locale).common.demo.switch}
                  </button>
                </form>
              )}
            </div>
          )}
          {children}
        </AppSettings>
      </body>
    </html>
  );
}
