import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { CheckIcon, DatabaseIcon, PlusIcon } from "@/components/icons";
import { KunfinLogo } from "@/components/kunfin-logo";
import { getMember } from "@/lib/auth";
import { companyCount, databaseFacts, hasAdministrator } from "@/lib/data/setup";
import { dbStartup } from "@/lib/db/startup";
import { messages } from "@/lib/i18n";
import type { Messages } from "@/lib/i18n/en";
import { listOrganizations, shownName } from "@/lib/organization";
import { databaseTarget, proofIsValid, setupCode, SETUP_COOKIE } from "@/lib/setup-code";
import {
  buttonClass,
  buttonRowClass,
  wizardButtonRowClass,
  cardClass,
  iconChoiceClass,
  iconChoiceHintClass,
  iconChoiceIconClass,
  noteClass,
  pageTitleClass,
  progressClass,
  progressSegmentClass,
  rowClass,
  secondaryButtonClass,
  stepNumberClass,
  stepTitleClass,
  warningClass,
} from "@/lib/ui";
import { RestoreButton } from "../(settings)/settings/restore-button";
import { checkAgain } from "./actions";
import { AccountForm, CodeForm, CompanyForm } from "./forms";

export const metadata = { title: messages("en").setup.title };

type T = Messages["setup"];
const STEPS = 5;

// The setup wizard (docs/hosting-move.md, section 5): kunfin's first page on a new copy, until it has an administrator.
// In English (the owner's choice). Which step shows comes from the state, not only the address:
// no DATABASE_URL → how to connect one; a database kunfin can't reach → what it tried; no SETUP_CODE → how to set one;
// then 1 the database's checks, 2 the setup code, 3 your account; once you're its administrator and signed in,
// 4 the backup question and the first company, 5 ready. With a company it's done: the page sends you into kunfin.
export default async function SetupPage({ searchParams }: PageProps<"/setup">) {
  const t = messages("en").setup;
  const { step, restored } = await searchParams;
  if (!process.env.DATABASE_URL) return <NoDatabase t={t} />;
  const started = dbStartup();
  if (started?.state === "failed") return <DatabaseError t={t} message={started.message} />;
  let admin: boolean;
  try {
    admin = await hasAdministrator();
  } catch (error) {
    return <DatabaseError t={t} message={error instanceof Error ? error.message : String(error)} />;
  }

  if (!admin) {
    if (!setupCode()) return <NoCode t={t} />;
    if (step === "code") return <CodeStep t={t} />;
    if (step === "account") {
      if (!proofIsValid((await cookies()).get(SETUP_COOKIE)?.value)) redirect("/setup?step=code");
      return <AccountStep t={t} />;
    }
    return <DatabaseStep t={t} facts={await databaseFacts()} />;
  }

  const member = await getMember();
  if (!member?.isAdmin) redirect("/login");
  const companies = await companyCount();
  if (step === "done" && companies > 0) {
    const names = (await listOrganizations()).map(shownName);
    return <DoneStep t={t} name={member.name} companies={names} restored={restored === "1"} />;
  }
  if (companies > 0) redirect("/");
  if (step === "company") return <CompanyStep t={t} />;
  if (step === "restore") return <RestoreStep t={t} />;
  return <BackupStep t={t} />;
}

// The page around every step: the logo, then one card with the title, the bar of five steps (step 0: none) and the step.
function Wizard({ t, step, children }: { t: T; step: number; children: ReactNode }) {
  const common = messages("en").common;
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-4">
      <KunfinLogo className="h-8" />
      <div className={`${cardClass} w-full max-w-lg`}>
        <h1 className={pageTitleClass}>{t.title}</h1>
        {step > 0 && (
          <div
            role="progressbar"
            aria-valuemin={1}
            aria-valuemax={STEPS}
            aria-valuenow={step}
            aria-label={common.stepOf.replace("{step}", String(step)).replace("{of}", String(STEPS))}
            className={`${progressClass} -mt-2`}
          >
            {Array.from({ length: STEPS }, (_, i) => (
              <span key={i} className={progressSegmentClass(i < step)} />
            ))}
          </div>
        )}
        {children}
      </div>
    </main>
  );
}

function Heading({ title, lead }: { title: string; lead?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <h2 className={stepTitleClass}>{title}</h2>
      {lead && <p className="text-muted">{lead}</p>}
    </div>
  );
}

const Code = ({ children }: { children: ReactNode }) => <code className="font-mono text-sm">{children}</code>;

// A row with a green tick: something setup did or checked.
function Done({ title, detail }: { title: string; detail?: string }) {
  return (
    <li className={`flex items-center gap-3 ${rowClass}`}>
      <span className="shrink-0 text-good">
        <CheckIcon />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="font-semibold">{title}</span>
        {detail && <span className="text-sm text-muted">{detail}</span>}
      </span>
    </li>
  );
}

// Numbered steps (as a how-to's).
function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className="flex flex-col gap-3">
      {items.map((item, i) => (
        <li key={i} className="flex items-start gap-3">
          <span className={stepNumberClass}>{i + 1}</span>
          <div className="min-w-0 flex-1 pt-0.5">{item}</div>
        </li>
      ))}
    </ol>
  );
}

function CheckAgain({ t }: { t: T }) {
  return (
    <form action={checkAgain} className={wizardButtonRowClass}>
      <span aria-hidden="true" className="sm:hidden" />
      <button type="submit" className={buttonClass}>
        {t.checkAgain}
      </button>
    </form>
  );
}

const primaryLink = `${buttonClass} inline-flex items-center justify-center`;
const secondaryLink = `${secondaryButtonClass} inline-flex items-center justify-center`;

function NoDatabase({ t }: { t: T }) {
  const n = t.noDatabase;
  const [before, after] = n.add.split("{name}");
  const [own, ownAfter] = n.ownComputer.split("{command}");
  return (
    <Wizard t={t} step={1}>
      <Heading title={n.title} lead={n.lead} />
      <Steps
        items={[
          n.create,
          <>
            {before}
            <Code>DATABASE_URL</Code>
            {after}
            <code className={`mt-2 block font-mono text-sm wrap-anywhere ${rowClass}`}>mysql://user:password@host:3306/database</code>
          </>,
          n.restart,
        ]}
      />
      <p className={noteClass}>
        <span>
          {own}
          <Code>docker compose up -d</Code>
          {ownAfter}
        </span>
      </p>
      <CheckAgain t={t} />
    </Wizard>
  );
}

function DatabaseError({ t, message }: { t: T; message: string }) {
  const e = t.dbError;
  const target = databaseTarget();
  const [before, after] = e.fix.split("{name}");
  return (
    <Wizard t={t} step={1}>
      <Heading title={e.title} />
      <p role="alert" className={warningClass}>
        <span className="font-semibold">{e.said}</span>
        <span className="wrap-anywhere">{message}</span>
      </p>
      {target && (
        <div className="flex flex-col gap-2">
          <h3 className="font-semibold">{e.tried}</h3>
          <dl className="flex flex-col gap-2">
            {[
              [e.server, target.server],
              [e.database, target.database],
              [e.user, target.user],
              [e.password, e.passwordSet],
            ].map(([label, value]) => (
              <div key={label} className={`flex justify-between gap-3 ${rowClass}`}>
                <dt>{label}</dt>
                <dd className="text-right wrap-anywhere text-muted">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      <p className="text-muted">
        {before}
        <Code>DATABASE_URL</Code>
        {after}
      </p>
      <CheckAgain t={t} />
    </Wizard>
  );
}

function NoCode({ t }: { t: T }) {
  const n = t.noCode;
  const [before, after] = n.add.split("{name}");
  return (
    <Wizard t={t} step={2}>
      <Heading title={n.title} lead={n.lead} />
      <Steps
        items={[
          <>
            {before}
            <Code>SETUP_CODE</Code>
            {after}
          </>,
          n.restart,
        ]}
      />
      <p className={noteClass}>{n.note}</p>
      <CheckAgain t={t} />
    </Wizard>
  );
}

function DatabaseStep({ t, facts }: { t: T; facts: { version: string; tables: number } }) {
  const d = t.database;
  return (
    <Wizard t={t} step={1}>
      <Heading title={d.title} lead={d.lead} />
      <ul className="flex flex-col gap-2">
        <Done title={d.connected} detail={facts.version} />
        <Done title={d.tables} detail={d.tablesDetail.replace("{n}", String(facts.tables))} />
      </ul>
      <p className={noteClass}>{d.note}</p>
      <div className={wizardButtonRowClass}>
        <span aria-hidden="true" className="sm:hidden" />
        <Link href="/setup?step=code" className={primaryLink}>
          {t.next}
        </Link>
      </div>
    </Wizard>
  );
}

function CodeStep({ t }: { t: T }) {
  const [before, after] = t.code.lead.split("{name}");
  return (
    <Wizard t={t} step={2}>
      <Heading
        title={t.code.title}
        lead={
          <>
            {before}
            <Code>SETUP_CODE</Code>
            {after}
          </>
        }
      />
      <CodeForm t={t} />
    </Wizard>
  );
}

function AccountStep({ t }: { t: T }) {
  return (
    <Wizard t={t} step={3}>
      <Heading title={t.account.title} lead={t.account.lead} />
      <AccountForm t={t} />
    </Wizard>
  );
}

// Do you have a backup? Yes goes to the restore step, No to the first company (picked at first).
function BackupStep({ t }: { t: T }) {
  const b = t.backup;
  return (
    <Wizard t={t} step={4}>
      <form action="/setup" method="get" className="flex flex-col gap-4">
        <fieldset className="flex flex-col gap-4">
          <legend className="contents">
            <Heading title={b.title} lead={b.lead} />
          </legend>
          <div className="grid grid-cols-2 gap-2">
            <label className={iconChoiceClass}>
              <input type="radio" name="step" value="restore" className="sr-only" />
              <span className={iconChoiceIconClass}>
                <DatabaseIcon />
              </span>
              <span>
                {b.yes}
                <span className={iconChoiceHintClass}>{b.yesHint}</span>
              </span>
            </label>
            <label className={iconChoiceClass}>
              <input type="radio" name="step" value="company" defaultChecked className="sr-only" />
              <span className={iconChoiceIconClass}>
                <PlusIcon />
              </span>
              <span>
                {b.no}
                <span className={iconChoiceHintClass}>{b.noHint}</span>
              </span>
            </label>
          </div>
        </fieldset>
        <div className={wizardButtonRowClass}>
          <span aria-hidden="true" className="sm:hidden" />
          <button className={primaryLink}>{t.next}</button>
        </div>
      </form>
    </Wizard>
  );
}

// Restore your backup: the same restore as Settings → Backup & Export (in English, as the wizard is), then on to Done.
function RestoreStep({ t }: { t: T }) {
  const b = t.backup;
  return (
    <Wizard t={t} step={4}>
      <Heading title={b.restoreTitle} lead={b.restoreLead} />
      <RestoreButton
        t={messages("en").settings.backup.restore}
        next="/setup?step=done&restored=1"
        back={
          <Link href="/setup?step=backup" className={secondaryLink}>
            {t.back}
          </Link>
        }
      />
    </Wizard>
  );
}

function CompanyStep({ t }: { t: T }) {
  return (
    <Wizard t={t} step={4}>
      <Heading title={t.company.title} lead={t.company.lead} />
      <CompanyForm t={t} />
    </Wizard>
  );
}

// restored: the wizard's restore brought a backup back (its companies, not a new one).
function DoneStep({ t, name, companies, restored }: { t: T; name: string; companies: string[]; restored: boolean }) {
  const d = t.done;
  return (
    <Wizard t={t} step={5}>
      <Heading title={d.title} lead={restored ? d.restoredLead : d.lead} />
      <ul className="flex flex-col gap-2">
        <Done title={d.account} detail={d.accountDetail.replace("{name}", name)} />
        <Done title={restored ? d.restoredCompany : d.company} detail={restored ? companies.join(", ") : (companies[0] ?? "")} />
        <Done title={d.closed} detail={d.closedDetail} />
      </ul>
      <p className={noteClass}>{d.note}</p>
      <div className={buttonRowClass}>
        <Link href="/settings/members" className={secondaryLink}>
          {d.invite}
        </Link>
        <Link href="/" className={primaryLink}>
          {d.open}
        </Link>
      </div>
    </Wizard>
  );
}
