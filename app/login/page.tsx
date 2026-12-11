import { redirect } from "next/navigation";
import { SubmitButton } from "@/components/form-parts";
import { KunfinLogo } from "@/components/kunfin-logo";
import { getSession } from "@/lib/auth";
import { isDemo } from "@/lib/demo";
import { DEMO_LOGINS, DEMO_PASSWORD } from "@/lib/demo-data";
import { browserLocale, messages } from "@/lib/i18n";
import { buttonClass, cardClass, noteClass, pageTitleClass, secondaryButtonClass, sectionTitleClass } from "@/lib/ui";
import { signInDemo } from "./actions";
import { LoginForm } from "./login-form";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.login.title);

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getSession()) redirect("/");
  // ?changed=1: back here after changing the password, which signs out every device; ?deleted=1: after Delete my account.
  const query = await searchParams;
  const changed = query.changed === "1";
  const deleted = query.deleted === "1";
  const t = messages(await browserLocale());
  // The kunfin logo above the card (about 32 px high); in the card, Sign in and the owners' company (ORG_NAME).
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-4">
      <KunfinLogo className="h-8" />
      <div className={`${cardClass} w-full max-w-sm`}>
        <div className="flex flex-col gap-1">
          <h1 className={pageTitleClass}>{t.login.title}</h1>
          {process.env.ORG_NAME && <p className="text-muted">{process.env.ORG_NAME}</p>}
        </div>
        {deleted && (
          <p role="status" className={noteClass}>
            {t.login.accountDeleted}
          </p>
        )}
        {changed && (
          <p role="status" className={noteClass}>
            {t.login.passwordChanged}
          </p>
        )}
        <LoginForm t={t.login} />
      </div>
      {isDemo() && (
        <section aria-labelledby="demo" className={`${cardClass} w-full max-w-sm`}>
          <div className="flex flex-col gap-1">
            <h2 id="demo" className={sectionTitleClass}>
              {t.login.demo.title}
            </h2>
            <p className="text-sm text-muted">{t.login.demo.lead}</p>
          </div>
          <ul className="flex flex-col gap-2">
            {DEMO_LOGINS.map((login, i) => (
              <li key={login.person}>
                <form action={signInDemo.bind(null, login.person)} className="flex flex-col gap-0.5">
                  <SubmitButton className={`${i === 0 ? buttonClass : secondaryButtonClass} w-full`}>
                    {t.login.demo.as.replace("{role}", t.settings.roles[login.person])}
                  </SubmitButton>
                  <span className="text-center text-xs text-muted">{t.login.demo.roles[login.person]}</span>
                </form>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted">{t.login.demo.typed.replace("{password}", DEMO_PASSWORD)}</p>
        </section>
      )}
    </main>
  );
}
