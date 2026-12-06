// One person's data as an Excel file (Settings → Backup & Export → Personal data): Details, then a sheet each for their
// leases, rent received, tenant bills and documents, in the viewer's language, to send to the person who asked. Plain,
// so tested.
import type { PersonData } from "./person-data.ts";
import type { Sheet } from "./xlsx.ts";

export type PersonTexts = {
  title: string; // "What kunfin holds about {name}, on {date}"
  note: string;
  details: string;
  leases: string;
  rent: string;
  bills: string;
  documents: string;
  columns: {
    field: string; value: string; firstName: string; lastName: string; phone: string; email: string; oib: string; added: string; cleared: string;
    property: string; city: string; from: string; to: string; rent: string; currency: string; month: string; receivedOn: string; utility: string; amount: string; name: string;
  };
};

export function personSheets(person: PersonData, made: string, t: PersonTexts): Sheet[] {
  const c = t.columns;
  const date = (iso: string | null) => (iso ? { date: iso } : null);
  return [
    {
      name: t.details,
      widths: [28, 40],
      rows: [
        { cells: [t.title.replace("{name}", person.name).replace("{date}", made)], bold: true },
        { cells: [t.note] },
        { cells: [] },
        { cells: [c.field, c.value], bold: true },
        { cells: [c.firstName, person.firstName] },
        { cells: [c.lastName, person.lastName] },
        { cells: [c.phone, person.phone] },
        { cells: [c.email, person.email] },
        { cells: [c.oib, person.oib] },
        { cells: [c.added, date(person.added)] },
        ...(person.cleared ? [{ cells: [c.cleared, date(person.cleared)] }] : []),
      ],
    },
    {
      name: t.leases,
      widths: [32, 16, 12, 12, 14, 10],
      rows: [
        { cells: [c.property, c.city, c.from, c.to, c.rent, c.currency], bold: true },
        ...person.leases.map((l) => ({ cells: [l.property, l.city, date(l.from), date(l.to), l.rentCents === null ? null : { cents: l.rentCents }, l.currency] })),
      ],
    },
    {
      name: t.rent,
      widths: [32, 12, 14],
      rows: [
        { cells: [c.property, c.month, c.receivedOn], bold: true },
        ...person.leases.flatMap((l) => l.payments.map((p) => ({ cells: [l.property, date(p.month), date(p.paidOn)] }))),
      ],
    },
    {
      name: t.bills,
      widths: [32, 28, 12, 14, 10],
      rows: [
        { cells: [c.property, c.utility, c.month, c.amount, c.currency], bold: true },
        ...person.bills.map((b) => ({ cells: [b.property, b.utility, date(b.month), { cents: b.cents }, b.currency] })),
      ],
    },
    {
      name: t.documents,
      widths: [40, 32, 12],
      rows: [{ cells: [c.name, c.property, c.added], bold: true }, ...person.documents.map((d) => ({ cells: [d.name, d.property, date(d.added)] }))],
    },
  ];
}
