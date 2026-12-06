import Link from "next/link";
import { HelpLink } from "@/components/help-link";
import { KunfinLogo } from "@/components/kunfin-logo";
import { APP_NAME, APP_VERSION } from "@/lib/about";
import type { Messages } from "@/lib/i18n/en";
import { companyPath, getOrganization } from "@/lib/organization";

// Help and MIT License: the same small underlined links, 40 px to tap.
const linkClass = "inline-flex min-h-10 items-center underline underline-offset-4 hover:text-ink";

// "kunfin v1.1.1 · MIT License" at the bottom of the sidebar (which has Help as a menu item), and with help "kunfin
// v1.1.1 · Help · MIT License" at the bottom of Settings on a phone, which has no sidebar. Help opens the guide
// (/help), MIT License Settings → About, where the license is in full. The symbol sits in a 20 px column, like the
// menu's icons, so it lines up with them.
export async function AboutLine({ t, help = false, className = "" }: { t: Messages["common"]; help?: boolean; className?: string }) {
  return (
    <div className={`flex items-center gap-3 text-xs text-muted ${className}`}>
      <span className="flex w-5 shrink-0 justify-center">
        <KunfinLogo kind="symbol" className="h-4" />
      </span>
      <div className="flex min-w-0 flex-wrap items-center gap-x-1.5">
        <span>
          {APP_NAME} v{APP_VERSION}
        </span>
        {help && (
          <>
            <span aria-hidden="true">·</span>
            <HelpLink href={companyPath(await getOrganization(), "/help")} className={linkClass}>
              {t.help}
            </HelpLink>
          </>
        )}
        <span aria-hidden="true">·</span>
        <Link href="/settings/about" className={linkClass}>
          {t.licenseLink}
        </Link>
      </div>
    </div>
  );
}
