import { getReach, requireEditorSomewhere } from "@/lib/auth";
import { messages } from "@/lib/i18n";
import { linkOptions } from "@/lib/supplier-catalog";
import { SettingsTitle } from "../menu";
import { SupplierList } from "../supplier-list";
import { supplierRows } from "../supplier-rows";
import { SupplierTabs } from "./supplier-tabs";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.settings.sections.suppliers);

// Suppliers (owners): who you pay for bills, utilities and insurance, shared by all your companies; found as you type,
// added and edited in a dialog, or added from a country's list (the Directory tab). Maintenance companies have their own tab.
export default async function SuppliersPage() {
  const member = await requireEditorSomewhere();
  const t = messages(member.locale);
  return (
    <div className="flex flex-col gap-5">
      <SettingsTitle t={t.settings} section="suppliers" />
      <SupplierTabs t={t.manage.directory} current="yours" />
      <SupplierList t={t.manage} rows={await supplierRows("bills", member.locale, t.manage)} category="bills" links={linkOptions()} canChange={(await getReach()).owns} />
    </div>
  );
}
