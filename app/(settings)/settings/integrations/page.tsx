import { ArrowUpRightIcon, BanknoteIcon, BuildingIcon, DatabaseIcon, HomeIcon, WalletIcon } from "@/components/icons";
import { requireOwnerOf } from "@/lib/auth";
import { messages } from "@/lib/i18n";
import { cardClass, iconTileClass, statusTagClass } from "@/lib/ui";
import { SettingsTitle } from "../menu";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.settings.sections.integrations);

// What kunfin connects to: the exchange rates today, the rest planned (coming soon), each with its icon.
const ITEMS = [
  ["rates", "connected", BanknoteIcon],
  ["airbnb", "soon", HomeIcon],
  ["booking", "soon", BuildingIcon],
  ["bank", "soon", WalletIcon],
  ["values", "soon", ArrowUpRightIcon],
  ["cloud", "soon", DatabaseIcon],
] as const;

// Integrations (owners): a card per service like the Contractors cards (icon, name and status, what it does, a hairline,
// one fact). Only what works is shown: the planned ones ("soon") stay hidden until they do (review 5.12.2026).
export default async function IntegrationsPage() {
  const member = await requireOwnerOf();
  const { settings: t } = messages(member.locale);
  return (
    <div className="flex flex-col gap-5">
      <SettingsTitle t={t} section="integrations" />
      <ul className="grid max-w-5xl gap-5 md:grid-cols-2">
        {ITEMS.filter(([, status]) => status !== "soon").map(([key, status, Icon]) => (
          <li key={key} className="flex">
            <article className={`${cardClass} w-full`}>
              <div className="flex items-center gap-3">
                <span className={iconTileClass}>
                  <Icon />
                </span>
                <h2 className="min-w-0 flex-1 font-semibold break-words">{t.integrations[key].title}</h2>
                <span className={statusTagClass(status)}>{t.status[status]}</span>
              </div>
              <p className="flex-1 text-muted">{t.integrations[key].text}</p>
              <p className="border-t border-rule pt-4 text-xs text-muted">{t.integrations[key].fact}</p>
            </article>
          </li>
        ))}
      </ul>
    </div>
  );
}
