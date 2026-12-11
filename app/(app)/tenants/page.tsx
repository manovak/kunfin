import { EmptyState } from "@/components/empty-state";
import { requireMember } from "@/lib/auth";
import { emptyHowTo } from "@/lib/empty-how-to";
import { messages } from "@/lib/i18n";
import { titled } from "@/lib/page-title";
import { pageTitleClass } from "@/lib/ui";
import { TenantList } from "./tenant-list";
import { tenantCards } from "./tenant-view";

export const generateMetadata = titled((t) => t.tenants.title);

// Tenants (the main menu, under Dashboard; docs/ui.md): everyone on a lease running today in the company you are in
// (tenant-view.ts), a card each. Former tenants stay in each property's lease history; a lease that starts later shows
// once it runs.
export default async function TenantsPage() {
  const member = await requireMember();
  const t = messages(member.locale).tenants;
  const cards = await tenantCards(member.locale, t);
  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className={pageTitleClass}>{t.title}</h1>
        <p className="text-muted">{t.description}</p>
      </header>
      {cards.length > 0 ? <TenantList t={t} cards={cards} /> : <EmptyState text={t.none} help={await emptyHowTo("lease")} />}
    </div>
  );
}
