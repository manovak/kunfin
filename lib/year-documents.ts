// Documents for a year (Settings → Backup & Export → Export): the ZIP's entries. A folder per property, each file named
// by its date and kind (with the extra it is for, under its main property: "Insurance · Parking 1"), then its own name
// ("Gundulićeva 12/2025-03-15 Insurance - policy.pdf"); characters a file name can't hold become spaces, and a name
// that is taken gets " (2)". Plain, so tested.
// id: the document's, for its address (/documents/<id>).
export type YearDocument = { path: string; name: string; property: string; date: string; kind: string; extra?: string | null; id?: string };

const clean = (text: string) =>
  text
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim() || "-";

export function zipEntries(documents: YearDocument[]): { path: string; entry: string }[] {
  const taken = new Set<string>();
  return [...documents]
    .sort((a, b) => a.property.localeCompare(b.property) || a.date.localeCompare(b.date) || a.name.localeCompare(b.name))
    .map((d) => {
      const extension = d.path.split(".").pop() ?? "";
      const name = clean(d.name);
      const [stem, ext] = /\.[a-z0-9]{2,4}$/i.test(name) ? [name.replace(/\.[^.]+$/, ""), name.slice(name.lastIndexOf("."))] : [name, extension && `.${extension}`];
      const base = `${clean(d.property)}/${d.date} ${clean(d.extra ? `${d.kind} · ${d.extra}` : d.kind)} - ${stem}`;
      let entry = `${base}${ext}`;
      for (let n = 2; taken.has(entry.toLowerCase()); n++) entry = `${base} (${n})${ext}`;
      taken.add(entry.toLowerCase());
      return { path: d.path, entry };
    });
}
