"use server";

import { requireAdmin } from "@/lib/auth";
import { getCosts, getUtilities } from "@/lib/costs";
import { DOCUMENT_BUCKET, getDocuments } from "@/lib/documents";
import { messages } from "@/lib/i18n";
import { todayIso } from "@/lib/i18n/locale";
import { getLeases } from "@/lib/leases";
import { getMaintenance } from "@/lib/maintenance";
import { extraName, extraTag } from "@/lib/extras";
import { getExtraParts, listCompanyAll, UUID } from "@/lib/properties";
import { getResultInput } from "@/lib/property-result";
import { yearResult } from "@/lib/result";
import { createClient } from "@/lib/supabase/server";
import { zipEntries, type YearDocument } from "@/lib/year-documents";

const GROUPS = ["rental", "home", "idle"] as const;

// Documents for a year (Settings → Backup & Export, administrators): one company's documents that go with the year's
// figures: a one-off cost's or a maintenance job's when it is dated that year, a lease's when it ran that year, a fixed
// cost's or insurance's when it counted that year, a utility's when it has a bill that year, and any other added that
// year. Each comes as a signed link the browser downloads itself (as the backup's files: Vercel limits responses to
// about 4.5 MB), with its name in the ZIP (lib/year-documents.ts).
export async function prepareYearDocuments(company: string, year: string): Promise<{ files: { entry: string; url: string }[]; missing: number }> {
  const member = await requireAdmin();
  if (!UUID.test(company) || !/^\d{4}$/.test(year)) return { files: [], missing: 0 };
  const { documents: d, common, property: tp } = messages(member.locale);
  const [from, to] = [`${year}-01-01`, `${year}-12-31`];
  const inYear = (date: string | null | undefined): date is string => !!date && date >= from && date <= to;
  const today = todayIso();

  // Its extras too: one linked since (Link one you have) keeps its own past, its documents named with the extra's name.
  const perProperty = await Promise.all(
    (await listCompanyAll(company)).map(async (property) => {
      const [documents, { contracts, expenses }, maintenance, leases, utilities, input, parts] = await Promise.all([
        getDocuments(property.id),
        getCosts(property.id),
        getMaintenance(property.id),
        getLeases(property.id),
        getUtilities(property.id),
        getResultInput(property.id),
        getExtraParts(property, tp.types),
      ]);
      // The extra a document is for: its own (a property's own document), else its item's.
      const itemExtra = new Map([...contracts, ...expenses, ...maintenance].map((item) => [item.id, item.extra_id]));
      const counted = new Set(GROUPS.flatMap((group) => yearResult(input, year, today, group).items.map((item) => item.id)));
      const expense = new Map(expenses.map((e) => [e.id, e.spent_on]));
      const job = new Map(maintenance.map((m) => [m.id, m.done_on]));
      const lease = new Map([...(leases.current ? [leases.current] : []), ...leases.upcoming, ...leases.previous].map((l) => [l.id, l]));
      const contract = new Map(contracts.map((c) => [c.id, c]));
      const utility = new Map(utilities.map((u) => [u.id, u]));
      return documents.flatMap((doc): YearDocument[] => {
        const added = todayIso(new Date(doc.created_at));
        const extra = extraTag(parts, doc.extra_id ?? itemExtra.get(doc.contract_id ?? doc.expense_id ?? doc.maintenance_id ?? ""), common.extras.extra) ?? (property.main_property_id ? extraName(property, tp.types) : property.name); // an extra's own: by its type while linked (one linked from on its own has no name)
        const keep = (date: string, kind: string) => [{ path: doc.path, name: doc.name, property: property.street, date, kind, extra }];
        if (doc.expense_id) {
          const on = expense.get(doc.expense_id);
          return inYear(on) ? keep(on, d.oneOffCosts) : [];
        }
        if (doc.maintenance_id) {
          const on = job.get(doc.maintenance_id);
          return inYear(on) ? keep(on, d.maintenance) : [];
        }
        if (doc.lease_id) {
          const l = lease.get(doc.lease_id);
          return l && !l.cancelled_at && l.start_date <= to && (l.end_date === null || l.end_date >= from) ? keep(added, d.leases) : [];
        }
        if (doc.contract_id) {
          const c = contract.get(doc.contract_id);
          return c && counted.has(c.id) ? keep(added, c.kind === "insurance" ? d.insurance : d.fixedCosts) : [];
        }
        if (doc.utility_id) {
          const u = utility.get(doc.utility_id);
          return u?.tenant_bill.some((bill) => bill.month.startsWith(year)) ? keep(added, d.utilities) : [];
        }
        const category = Object.entries(d.categories).find(([key]) => key === doc.category)?.[1];
        return inYear(added) ? keep(added, category ?? d.own) : [];
      });
    }),
  );

  const entries = zipEntries(perProperty.flat());
  if (entries.length === 0) return { files: [], missing: 0 };
  const supabase = await createClient();
  const paths = entries.map((e) => e.path);
  // Ten minutes, enough to download every file one after another; still short-lived.
  const signed = await supabase.storage.from(DOCUMENT_BUCKET).createSignedUrls(paths, 600);
  if (signed.error) throw signed.error;
  const urls = new Map(signed.data.flatMap((s) => (s.signedUrl && s.path ? [[s.path, s.signedUrl] as const] : [])));
  const files = entries.flatMap((e) => {
    const url = urls.get(e.path);
    return url ? [{ entry: e.entry, url }] : [];
  });
  return { files, missing: entries.length - files.length };
}
