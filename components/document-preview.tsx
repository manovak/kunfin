"use client";

import { DialogButton } from "@/components/dialog";
import { secondaryButtonClass } from "@/lib/ui";

// A document's name that opens it in a dialog over the page (a lease's documents): the file shown by the browser (its
// PDF viewer, or the image), with Download and Open in a new tab. On a phone it opens in a new tab instead, as phones
// don't show PDFs inside a page well.
export function DocumentPreview({ document, className, labels }: {
  document: { id: string; name: string };
  className: string;
  labels: { openNewTab: string; download: string };
}) {
  const href = `/documents/${document.id}`;
  return (
    <>
      <a href={href} target="_blank" rel="noopener" title={document.name} className={`${className} md:hidden`}>
        {document.name}
      </a>
      <DialogButton label={document.name} buttonClassName={`${className} hidden w-full text-left md:block`} title={document.name} width="max-w-4xl">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <a href={`${href}?download`} className={`${secondaryButtonClass} inline-flex items-center`}>
              {labels.download}
            </a>
            <a href={href} target="_blank" rel="noopener" className={`${secondaryButtonClass} inline-flex items-center`}>
              {labels.openNewTab}
            </a>
          </div>
          <iframe src={href} title={document.name} className="h-160 w-full rounded-2xl border border-line bg-surface-2" />
        </div>
      </DialogButton>
    </>
  );
}
