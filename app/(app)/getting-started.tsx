import { hideGettingStarted } from "@/app/(settings)/settings/account/actions";
import { HelpLink } from "@/components/help-link";
import { CheckIcon, ChevronRightIcon } from "@/components/icons";
import type { Member } from "@/lib/auth";
import { emptyHowTo } from "@/lib/empty-how-to";
import { firstCompany, startCard, type StartStep } from "@/lib/getting-started";
import type { Messages } from "@/lib/i18n/en";
import { listOwnedOrganizations } from "@/lib/organization";
import { canOwn } from "@/lib/roles";
import { startProgress } from "@/lib/data/reminders";
import { cardClass, cardHeaderClass, rowClass, secondaryButtonClass, sectionTitleClass, textLinkClass } from "@/lib/ui";

// The how-to behind each step's "How ›" (lib/help.ts EMPTY_HOW_TOS).
const HOW_TO = { property: "property", lease: "lease", cost: "fixedCost", member: "invite", backup: "backup" } as const satisfies Record<StartStep, string>;

// "Get started with kunfin" at the top of the Dashboard (docs/ui.md): for an owner, in the first company they made
// (lib/getting-started.ts), until every step is done or they press Hide (for them only). The steps tick themselves
// from what the company has: a property, a lease or a home's agreement, a fixed cost, someone else with access, and
// (administrators) a backup; one not done has "How ›" to its how-to. propertyIds: the company's properties.
export async function GettingStarted({ member, t, propertyIds }: { member: Member; t: Messages["home"]["start"]; propertyIds: string[] }) {
  if (member.gettingStartedHidden || !canOwn(member)) return null;
  if (firstCompany(await listOwnedOrganizations(member.id, member.isAdmin))?.id !== member.organizationId) return null;
  const { lease, cost, others, backup } = await startProgress({ userId: member.id }, member.organizationId, propertyIds);
  const steps = startCard({ property: propertyIds.length > 0, lease, cost, member: others, backup }, member.isAdmin, false);
  if (!steps) return null;
  const how = await Promise.all(steps.map(({ step, done }) => (done ? null : emptyHowTo(HOW_TO[step]))));
  return (
    <section aria-labelledby="getting-started" className={cardClass}>
      <div className={cardHeaderClass}>
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id="getting-started" className={sectionTitleClass}>
            {t.title}
          </h2>
          <p className="text-sm text-muted">{t.progress.replace("{done}", String(steps.filter((s) => s.done).length)).replace("{n}", String(steps.length))}</p>
        </div>
        <form action={hideGettingStarted}>
          <button type="submit" className={secondaryButtonClass}>
            {t.hide}
          </button>
        </form>
      </div>
      <ul className="grid gap-2 md:grid-cols-3">
        {steps.map(({ step, done }, i) => (
          <li key={step} className={`flex min-h-12 items-center gap-3 ${rowClass}`}>
            {done ? (
              <span className="shrink-0 text-good">
                <CheckIcon />
              </span>
            ) : (
              <span aria-hidden="true" className="size-5 shrink-0 rounded-full border-2 border-faint" />
            )}
            <span className={`min-w-0 flex-1 ${done ? "text-muted line-through" : "font-semibold"}`}>
              {t.steps[step]}
              <span className="sr-only"> · {done ? t.done : t.todo}</span>
            </span>
            {how[i] && (
              <HelpLink href={how[i].href} className={`${textLinkClass} inline-flex shrink-0 items-center gap-1 text-sm`}>

                <span className="sr-only">: {how[i].label}</span>
                <ChevronRightIcon />
              </HelpLink>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
