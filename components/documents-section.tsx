"use client";

import { useState } from "react";
import { removeDocument, type DocumentLink } from "@/app/(app)/documents/actions";
import { FilesField, uploadDocuments } from "@/components/document-upload";
import { ConfirmButton } from "@/components/form-parts";
import { rowClass, smallButtonClass } from "@/lib/ui";

// One of the item's documents: its name, the day it was added (formatted), and whether this member may remove it.
export type SectionDocument = { id: string; name: string; added: string; removable: boolean };
type Labels = {
  title: string;
  dropHere: string;
  added: string;
  remove: string;
  removeConfirm: string;
  none: string;
  toRemove: string;
  add: string;
  uploading: string;
  failed: string;
  wrongType: string;
  tooBig: string;
};

// What a Documents section holds until its form is saved: the files picked and the documents marked to go. apply runs
// after the item itself is saved: the files go in (linked to it), the marked ones are removed; what failed is named.
export function useDocumentChanges(propertyId: string, labels: Labels) {
  const [files, setFiles] = useState<File[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const apply = async (link: DocumentLink) => {
    const { refused, left } = files.length > 0 ? await uploadDocuments(propertyId, link, files, labels) : { refused: [], left: [] };
    setFiles(left);
    for (const id of removed) await removeDocument(id);
    setRemoved([]);
    return refused;
  };
  return { files, setFiles, removed, setRemoved, apply };
}

// The Documents section at the foot of an item's Edit (a policy, a lease, a maintenance entry, a one-off cost):
// a drop area for new files, then the item's documents with the day they were added, each
// with Remove (it asks first). Nothing changes until the form is saved; Cancel drops it all. A hidden field holds what
// is to go, so the dialog asks before discarding that too.
export function DocumentsSection({ labels, documents, changes }: { labels: Labels; documents: SectionDocument[]; changes: ReturnType<typeof useDocumentChanges> }) {
  const shown = documents.filter((d) => !changes.removed.includes(d.id));
  const going = documents.filter((d) => changes.removed.includes(d.id));
  return (
    <section className="flex flex-col gap-3 border-t border-rule pt-4">
      <h3 className="font-semibold">{labels.title}</h3>
      <input type="hidden" name="removedDocuments" value={changes.removed.join(",")} />
      <FilesField label={labels.dropHere} labels={labels} files={changes.files} onChange={changes.setFiles} drop />
      {shown.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {shown.map((d) => (
            <li key={d.id} className={`flex items-center justify-between gap-3 ${rowClass}`}>
              <span className="min-w-0">
                <a href={`/documents/${d.id}`} target="_blank" rel="noopener" className="block truncate font-semibold underline-offset-2 hover:underline">
                  {d.name}
                </a>
                <span className="text-xs text-muted tabular-nums">{labels.added.replace("{date}", d.added)}</span>
              </span>
              {d.removable && (
                <ConfirmButton question={labels.removeConfirm} className={`${smallButtonClass} shrink-0`} onConfirm={() => changes.setRemoved([...changes.removed, d.id])}>
                  {labels.remove}
                </ConfirmButton>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{labels.none}</p>
      )}
      {going.length > 0 && <p className="text-sm text-muted">{labels.toRemove.replace("{names}", going.map((d) => d.name).join(", "))}</p>}
    </section>
  );
}
