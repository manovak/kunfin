import Link from "next/link";
import { KunfinLogo } from "@/components/kunfin-logo";
import { browserLocale, messages } from "@/lib/i18n";
import { cardClass, pageTitleClass, textLinkClass } from "@/lib/ui";
import { titled } from "@/lib/page-title";
import { resetPassword } from "./actions";
import { openSignInLink } from "./link";
import { ResetForm } from "./reset-form";

export const generateMetadata = titled((t) => t.reset.title);

// A sign-in link (Settings → Members → a person's Edit, Copy sign-in link), opened signed out: the secret in the address
// finds the link; a used or run-out one says to ask an administrator for a new one. Laid out like joining.
export default async function ResetPage({ params }: PageProps<"/reset/[token]">) {
  const { token } = await params;
  const t = messages(await browserLocale());
  const link = await openSignInLink(token);
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-4">
      <KunfinLogo className="h-8" />
      <div className={`${cardClass} w-full max-w-sm`}>
        <div className="flex flex-col gap-1">
          <h1 className={pageTitleClass}>{t.reset.title}</h1>
          <p className="text-muted break-words">{link ? t.reset.hint.replace("{email}", link.email) : t.reset.gone}</p>
        </div>
        {link ? (
          <ResetForm t={t.reset} account={t.settings} action={resetPassword.bind(null, token)} email={link.email} />
        ) : (
          <Link href="/login" className={`${textLinkClass} self-start`}>
            {t.reset.toSignIn}
          </Link>
        )}
      </div>
    </main>
  );
}
