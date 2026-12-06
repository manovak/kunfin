import { KunfinLogo } from "@/components/kunfin-logo";
import { browserLocale, messages } from "@/lib/i18n";
import { cardClass, pageTitleClass } from "@/lib/ui";
import { join } from "./actions";
import { openInvite } from "./invite";
import { JoinForm } from "./join-form";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.join.title);

// An invite link (Settings → Members → Invite), opened signed out: the secret in the address finds the invite; a used,
// cancelled or run-out link says to ask for a new one. Laid out like the sign-in page.
export default async function JoinPage({ params }: PageProps<"/join/[token]">) {
  const { token } = await params;
  const t = messages(await browserLocale());
  const invite = await openInvite(token);
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-4">
      <KunfinLogo className="h-8" />
      <div className={`${cardClass} w-full max-w-sm`}>
        <div className="flex flex-col gap-1">
          <h1 className={pageTitleClass}>{t.join.title}</h1>
          <p className="text-muted break-words">{invite ? t.join.hint.replace("{email}", invite.email) : t.join.gone}</p>
        </div>
        {invite && <JoinForm t={t.join} account={t.settings} action={join.bind(null, token)} email={invite.email} name={invite.name} />}
      </div>
    </main>
  );
}
