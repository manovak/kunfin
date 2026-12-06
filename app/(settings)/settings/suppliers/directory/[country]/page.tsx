import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { getMember, requireEditorSomewhere } from "@/lib/auth";
import { listCompanies } from "@/lib/costs";
import { countryName, isCountry } from "@/lib/countries";
import { messages } from "@/lib/i18n";
import { CATALOG_KINDS, CATALOGS, directoryRows } from "@/lib/supplier-catalog";
import { buttonClass, cardClass, countryCodeClass, sectionTitleClass, textLinkClass } from "@/lib/ui";
import { CompanyDialog } from "../../../company-form";
import { SettingsTitle } from "../../../menu";
import { SupplierTabs } from "../../supplier-tabs";
import { CountryList } from "./country-list";
import { ChevronLeftIcon, PlusIcon } from "@/components/icons";

export async function generateMetadata({ params }: PageProps<"/settings/suppliers/directory/[country]">): Promise<Metadata> {
  const code = (await params).country.toUpperCase();
  const member = await getMember();
  if (!member || !isCountry(code)) return {};
  return { title: `${countryName(member.locale, code)} · ${messages(member.locale).manage.directory.tabs.directory}` };
}

// One country's list (owners), e.g. /settings/suppliers/directory/hr: every supplier alphabetically, + Add each, or
// + Add your own; Kind and Region filters, each alphabetical.
export default async function CountryPage({ params }: PageProps<"/settings/suppliers/directory/[country]">) {
  const member = await requireEditorSomewhere();
  const code = (await params).country.toUpperCase();
  const catalog = isCountry(code) ? CATALOGS[code] : undefined;
  if (!isCountry(code) || !catalog) notFound();
  const t = messages(member.locale);
  const d = t.manage.directory;
  const companies = await listCompanies();
  const rows = directoryRows(code, companies, d.nationwide);
  const byName = (collator: Intl.Collator) => (a: [string, string], b: [string, string]) => collator.compare(a[1], b[1]);
  const regions = Object.entries(catalog.regions).sort(byName(new Intl.Collator("hr")));
  const kinds = CATALOG_KINDS.filter((k) => rows.some((r) => r.kinds.includes(k)))
    .map((k): [string, string] => [k, d.kinds[k]])
    .sort(byName(new Intl.Collator(member.locale)));
  return (
    <div className="flex flex-col gap-5">
      <SettingsTitle t={t.settings} section="suppliers" />
      <SupplierTabs t={d} current="directory" />
      <section aria-labelledby="country-title" className={`${cardClass} max-w-5xl gap-3`}>
        <Link href="/settings/suppliers/directory" className={`${textLinkClass} inline-flex items-center gap-1 self-start text-sm`}>
          <ChevronLeftIcon />
          {d.allCountries}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <span className={countryCodeClass}>{code}</span>
          <span className="flex min-w-0 flex-1 flex-col">
            <h2 id="country-title" className={sectionTitleClass}>
              {countryName(member.locale, code)}
            </h2>
            <span className="text-sm text-muted">
              {/* Each part kept whole with its "·", so a wrap never starts a line with the dot. */}
              {d.counts
                .replace("{count}", String(rows.length))
                .replace("{yours}", String(rows.filter((r) => r.yours).length))
                .split(" · ")
                .map((part, i, parts) => (
                  <Fragment key={part}>
                    <span className="whitespace-nowrap">
                      {part}
                      {i < parts.length - 1 && " ·"}
                    </span>
                    {i < parts.length - 1 && " "}
                  </Fragment>
                ))}
            </span>
          </span>
          <CompanyDialog
            label={
              <>
                <PlusIcon />
                {d.addOwn}
              </>
            }
            buttonClassName={`${buttonClass} inline-flex items-center gap-2`} t={t.manage} category="bills" />
        </div>
        <CountryList t={d} search={t.manage.list} rows={rows} kinds={kinds} regions={regions} />
      </section>
    </div>
  );
}
