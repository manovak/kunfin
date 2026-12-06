import { DocumentTiles } from "@/components/document-list";
import { DocumentUpload } from "@/components/document-upload";
import type { Member } from "@/lib/auth";
import type { DocumentRow } from "@/lib/documents";
import type { Messages } from "@/lib/i18n/en";
import type { Locale } from "@/lib/i18n/locale";

// A lease's documents (signed lease, annexes, handover record), at the foot of its card, to open: a current or future
// lease's change in its Edit (a co-owner's Documents); an ended or cancelled one keeps Add documents right of the
// heading for any member (canAdd). A name opens the file in a dialog over the page (a new tab on a phone); there a
// document is removed in its Edit on the Documents tab, which lists them as well. member: kept for the callers.
export function LeaseDocuments({ propertyId, leaseId, documents, locale, canAdd, t }: {
  propertyId: string;
  leaseId: string;
  documents: DocumentRow[];
  member: Pick<Member, "id" | "role">;
  locale: Locale;
  canAdd: boolean;
  t: Messages["documents"];
}) {
  const own = documents.filter((d) => d.lease_id === leaseId);
  return (
    <div className="flex flex-col gap-3 border-t border-rule pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">
          {t.title} <span className="font-normal text-muted tabular-nums">{own.length}</span>
        </h3>
        {canAdd && <DocumentUpload propertyId={propertyId} link={{ leaseId }} labels={t} />}
      </div>
      <DocumentTiles documents={own} locale={locale} canRemove={() => false} labels={t} preview={t} />
    </div>
  );
}
