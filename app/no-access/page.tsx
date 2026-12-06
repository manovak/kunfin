import { redirect } from "next/navigation";
import { signOut } from "@/app/actions";
import { KunfinLogo } from "@/components/kunfin-logo";
import { claimFirstOwner, getMember, getSession } from "@/lib/auth";
import { browserLocale, messages } from "@/lib/i18n";
import { buttonClass, cardClass, pageTitleClass } from "@/lib/ui";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.noAccess.title);

// Signed in, but no member row: show nothing of the app, only a way out. On a new copy with no members at all, the
// first person to sign in becomes its owner instead and goes on to an empty Dashboard.
export default async function NoAccessPage() {
  if (!(await getSession())) redirect("/login");
  if ((await getMember()) || (await claimFirstOwner())) redirect("/");
  const t = messages(await browserLocale());
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-4">
      <KunfinLogo className="h-8" />
      <div className={`${cardClass} w-full max-w-sm`}>
        <h1 className={pageTitleClass}>{t.noAccess.title}</h1>
        <p className="font-normal text-muted">{t.noAccess.body}</p>
        <form action={signOut}>
          <button type="submit" className={buttonClass}>
            {t.common.signOut}
          </button>
        </form>
      </div>
    </main>
  );
}
