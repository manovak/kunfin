"use client";

import Link from "next/link";
import { useAppSettings } from "@/components/app-settings";
import { buttonClass, cardClass, pageTitleClass, secondaryButtonClass } from "@/lib/ui";

const homeLinkClass = `${secondaryButtonClass} inline-flex items-center`;

// The error page (error.tsx). Try again fetches and renders the page again. Next.js never sends an error's details to
// the browser, only a code that matches the server's log entry.
export function ErrorView({ error, retry }: { error: unknown; retry: () => void }) {
  const { common: t } = useAppSettings();
  const digest = typeof error === "object" && error !== null && "digest" in error && typeof error.digest === "string" ? error.digest : null;
  return (
    <section role="alert" className={`${cardClass} max-w-xl`}>
      <h1 className={pageTitleClass}>{t.errorTitle}</h1>
      <p className="font-normal text-muted">{t.errorText}</p>
      {digest && <p className="text-xs font-medium text-muted">{t.errorCode.replace("{code}", digest)}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => retry()} className={buttonClass}>
          {t.tryAgain}
        </button>
        <Link href="/" className={homeLinkClass}>
          {t.backHome}
        </Link>
      </div>
    </section>
  );
}

// A page or record that doesn't exist (not-found.tsx, and notFound() in a page).
export function NotFoundView() {
  const { common: t } = useAppSettings();
  return (
    <section className={`${cardClass} max-w-xl`}>
      <h1 className={pageTitleClass}>{t.notFoundTitle}</h1>
      <p className="font-normal text-muted">{t.notFoundText}</p>
      <Link href="/" className={homeLinkClass}>
        {t.backHome}
      </Link>
    </section>
  );
}

// Shown while a page loads (loading.tsx): grey cards in the page's shape; screen readers hear "Loading…".
export function LoadingView() {
  const { common: t } = useAppSettings();
  return (
    <div role="status" className="flex flex-col gap-4">
      <span className="sr-only">{t.loading}</span>
      {["w-1/3", "w-1/2"].map((width) => (
        <div key={width} aria-hidden="true" className={`${cardClass} motion-safe:animate-pulse`}>
          <div className={`h-4 ${width} rounded-full bg-surface-2`} />
          <div className="h-10 w-full rounded-2xl bg-surface-2" />
          <div className="h-10 w-2/3 rounded-2xl bg-surface-2" />
        </div>
      ))}
    </div>
  );
}
