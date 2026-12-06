import Link from "next/link";
import type { DocumentRow } from "@/lib/documents";
import { cardClass, secondaryButtonClass, sectionTitleClass } from "@/lib/ui";

const linkClass = `${secondaryButtonClass} inline-flex items-center`;

// The right-hand viewer on wide screens: the chosen file shown by the browser itself (PDF viewer or image), loaded
// through /documents/<id>, which checks the login and hands out a link valid for one minute. closeHref: where Close
// goes (none where a document always shows, the first one by default); empty: what it says when there is no document
// to show at all (else the hint to click one).
export function DocumentViewer({ document, closeHref, empty, labels }: {
  document: DocumentRow | null;
  closeHref?: string;
  empty?: string;
  labels: { close: string; openNewTab: string; viewerHint: string; download: string };
}) {
  return (
    <section className={`${cardClass} sticky top-4 hidden xl:flex`}>
      {document ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className={`${sectionTitleClass} min-w-0 break-words`}>{document.name}</h2>
            <div className="flex flex-wrap gap-2">
              <a href={`/documents/${document.id}?download`} className={linkClass}>
                {labels.download}
              </a>
              <a href={`/documents/${document.id}`} target="_blank" rel="noopener" className={linkClass}>
                {labels.openNewTab}
              </a>
              {closeHref && (
                <Link href={closeHref} scroll={false} className={linkClass}>
                  {labels.close}
                </Link>
              )}
            </div>
          </div>
          <iframe key={document.id} src={`/documents/${document.id}`} title={document.name} className="h-[75vh] w-full rounded-2xl border border-line bg-surface-2" />
        </>
      ) : (
        <p className="font-normal text-muted">{empty ?? labels.viewerHint}</p>
      )}
    </section>
  );
}
