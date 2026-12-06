import Link from "next/link";
import type { ReactNode } from "react";
import type { Messages } from "@/lib/i18n/en";
import { EDIT_STEPS, type SetupStep } from "@/lib/setup";
import { cardClass, cardHeaderClass, rowClass, secondaryButtonClass, sectionTitleClass, smallButtonClass } from "@/lib/ui";

type T = Messages["property"]["setup"];

// "Finish setting up" at the top of a property's Overview, for owners while a step is missing (lib/setup.ts). A row per
// step: what is missing (with a hint for some) and Add, a link to the tab that holds it (hrefs). The steps the property's
// Edit holds (purchase, photo, land register) have no button of their own: one Edit, passed in as edit, sits under the rows.
// Hide (a form posting hideSetup) puts the card away for everyone.
export function SetupCard({ steps, t, hrefs, edit, hide, className }: {
  steps: SetupStep[];
  t: T;
  hrefs: Partial<Record<SetupStep, string>>;
  edit: ReactNode;
  hide: () => Promise<void>;
  className: string;
}) {
  const hints: Partial<Record<SetupStep, string>> = t.hints;
  const viaEdit = steps.some((step) => EDIT_STEPS.includes(step));
  return (
    <section aria-labelledby="setup" className={`${cardClass} ${className}`}>
      <div className={cardHeaderClass}>
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id="setup" className={sectionTitleClass}>
            {t.title}
          </h2>
          <p className="text-sm text-muted">{t.intro}</p>
        </div>
        <form action={hide}>
          <button type="submit" className={secondaryButtonClass}>
            {t.hide}
          </button>
        </form>
      </div>
      <ul className="grid gap-2 md:grid-cols-3">
        {steps.map((step) => {
          const href = hrefs[step];
          return (
            <li key={step} className={`flex items-center justify-between gap-3 ${rowClass}`}>
              <span className="flex min-w-0 flex-col">
                <span className="font-semibold">{t.steps[step]}</span>
                {hints[step] && <span className="text-xs text-muted">{hints[step]}</span>}
              </span>
              {href && (
                <Link href={href} className={`${smallButtonClass} inline-flex shrink-0 items-center`}>
                  {t.add}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
      {viaEdit && <div className="flex justify-end">{edit}</div>}
    </section>
  );
}
