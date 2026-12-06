import { APP_NAME, APP_VERSION, licenseParagraphs } from "@/lib/about";
import { requireMember } from "@/lib/auth";
import { messages } from "@/lib/i18n";
import { cardClass, sectionTitleClass, settingLabelClass, settingRowClass } from "@/lib/ui";
import { SettingsTitle } from "../menu";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.settings.sections.about);

const DB_PUSH = "npx supabase db push";

// About (everyone): which kunfin this is, how to update it (administrators: they run the copy), what its owner is
// responsible for, and the license in full (the version line's MIT License link opens this page).
export default async function AboutPage() {
  const member = await requireMember();
  const { settings: t } = messages(member.locale);
  const a = t.about;
  const steps = (list: readonly string[]) => (
    <ol className="list-decimal pl-5 text-sm leading-6">
      {list.map((step) => (
        <li key={step}>{step}</li>
      ))}
    </ol>
  );
  const [before, after] = a.databaseStep.split("{command}");

  return (
    <div className="flex flex-col gap-5">
      <SettingsTitle t={t} section="about" />
      <div className="flex max-w-3xl flex-col gap-5">
        <section aria-labelledby="copy" className={`${cardClass} gap-1`}>
          <h2 id="copy" className={sectionTitleClass}>
            {a.copy}
          </h2>
          <div className={settingRowClass}>
            <span className={settingLabelClass}>{a.version}</span>
            <span className="min-w-0 flex-1 font-semibold">
              {APP_NAME} {APP_VERSION}
            </span>
          </div>
        </section>

        {member.isAdmin && (
          <section aria-labelledby="update" className={`${cardClass} gap-1`}>
            <h2 id="update" className={sectionTitleClass}>
              {a.update}
            </h2>
            <p className="pb-2 text-sm text-muted">{a.updateHint}</p>
            <div className={settingRowClass}>
              <span className={settingLabelClass}>{a.fromGithub}</span>
              <span className="min-w-0 flex-1">{steps(a.githubSteps)}</span>
            </div>
            <div className={settingRowClass}>
              <span className={settingLabelClass}>{a.fromZip}</span>
              <span className="min-w-0 flex-1">{steps(a.zipSteps)}</span>
            </div>
            <div className={settingRowClass}>
              <span className={settingLabelClass}>{a.database}</span>
              <span className="min-w-0 flex-1 text-sm">
                {before}
                <code className="rounded-md bg-surface-2 px-1.5 py-0.5">{DB_PUSH}</code>
                {after}
              </span>
            </div>
          </section>
        )}

        <section aria-labelledby="responsibilities" className={cardClass}>
          <h2 id="responsibilities" className={sectionTitleClass}>
            {a.responsibilities}
          </h2>
          <p className="text-sm">{a.intro}</p>
          <ul className="flex list-disc flex-col gap-2 pl-5 text-sm leading-6">
            {a.duties.map((duty) => (
              <li key={duty.title}>
                <b className="font-semibold">{duty.title}</b> {duty.text}
              </li>
            ))}
          </ul>
        </section>

        {/* The LICENSE file itself, as the version line's MIT License link used to show in a window. */}
        <section aria-labelledby="license" className={cardClass}>
          <h2 id="license" className={sectionTitleClass}>
            {a.license}
          </h2>
          <div className="flex flex-col gap-3 text-sm">
            {licenseParagraphs().map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
