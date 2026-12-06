import Link from "next/link";
import type { ReactNode } from "react";
import { removeDocument } from "@/app/(app)/documents/actions";
import { DocumentPreview } from "@/components/document-preview";
import { ConfirmButton } from "@/components/form-parts";
import { FileIcon } from "@/components/icons";
import type { DocumentRow } from "@/lib/documents";
import { formatDate, formatNumber, type Locale } from "@/lib/i18n/locale";
import { rowClass, rowTagClass, smallButtonClass, xButtonClass } from "@/lib/ui";

type Props = {
  documents: DocumentRow[];
  canRemove: (document: DocumentRow) => boolean;
  labels: { none: string; remove: string; removeConfirm: string; edit: string };
  viewHref?: (document: DocumentRow) => string;
};

const size = (locale: Locale, bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${formatNumber(locale, Math.round(bytes / 104857.6) / 10)} MB`;

// The file's name, opening it. With viewHref, a click on a wide screen shows the file in the page's viewer;
// phones still open it in a new tab (they don't show PDFs inside a page well).
function DocumentName({ document, viewHref, className }: { document: DocumentRow; viewHref?: Props["viewHref"]; className: string }) {
  return (
    <>
      {/* title: the whole name where it is cut off (tiles and chips). */}
      <a href={`/documents/${document.id}`} target="_blank" rel="noopener" title={document.name} className={`${className} ${viewHref ? "xl:hidden" : ""}`}>
        {document.name}
      </a>
      {viewHref && (
        <Link href={viewHref(document)} scroll={false} title={document.name} className={`${className} hidden xl:inline`}>
          {document.name}
        </Link>
      )}
    </>
  );
}

// Files of a property, policy or lease: its name (a click anywhere on the row opens it), date · size and note; where
// allowed, remove (asks first). edit: an Edit button (note, type and Remove, in a dialog; the Documents tab), or null
// for one this member may not change. tag: the extra a document is for, beside its date (the Documents tab).
export function DocumentList({ documents, locale, canRemove, labels, viewHref, edit, tag }: Props & {
  locale: Locale;
  edit?: (document: DocumentRow) => ReactNode;
  tag?: (document: DocumentRow) => string | null;
}) {
  const nameClass = "font-semibold break-words underline-offset-2 before:absolute before:inset-0 hover:underline";
  if (documents.length === 0) return <p className="text-sm font-normal text-muted">{labels.none}</p>;
  return (
    <ul className="flex flex-col gap-2">
      {documents.map((document) => (
        <li key={document.id} className={`relative flex flex-wrap items-center justify-between gap-3 ${rowClass}`}>
          <div className="min-w-0">
            <DocumentName document={document} viewHref={viewHref} className={nameClass} />
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <p className="text-xs font-medium text-muted">
                {formatDate(locale, document.created_at.slice(0, 10))} · {size(locale, document.size_bytes)}
              </p>
              {tag?.(document) && <span className={rowTagClass}>{tag(document)}</span>}
            </div>
            {document.note && <p className="text-sm font-normal break-words">{document.note}</p>}
          </div>
          {edit?.(document) && <div className="relative flex">{edit(document)}</div>}
          {canRemove(document) && (
            <div className="relative flex flex-wrap gap-2">
              <form action={removeDocument.bind(null, document.id)}>
                <ConfirmButton question={labels.removeConfirm} className={smallButtonClass}>
                  {labels.remove}
                </ConfirmButton>
              </form>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

// The same files as tiles in a grid (a lease's documents, the property's own on Overview): name, its type (when type
// is given), note and the day it was added, with × to remove it where allowed.
// preview: a name opens the file in a dialog over the page (with these texts) instead of a new tab.
export function DocumentTiles({ documents, locale, canRemove, labels, type, preview }: Omit<Props, "labels" | "viewHref"> & {
  locale: Locale;
  labels: Props["labels"] & { added: string };
  type?: (document: DocumentRow) => string | null;
  preview?: { openNewTab: string; download: string };
}) {
  if (documents.length === 0) return <p className="text-sm font-normal text-muted">{labels.none}</p>;
  // Columns by the space the tiles get (a whole-width lease card, or the narrower Overview card), not by the screen.
  return (
    <div className="@container">
      <ul className="grid gap-2 @md:grid-cols-2 @xl:grid-cols-3">
        {documents.map((document) => (
          <li key={document.id} className="flex min-h-14 min-w-0 items-center gap-3 rounded-2xl bg-surface-2 py-2.5 pr-1.5 pl-3.5">
            <span className="shrink-0 text-muted">
              <FileIcon />
            </span>
            <div className="flex min-w-0 flex-1 flex-col leading-tight">
              {preview ? (
                <DocumentPreview document={document} labels={preview} className="truncate text-sm font-semibold underline-offset-2 hover:underline" />
              ) : (
                <DocumentName document={document} className="block truncate text-sm font-semibold underline-offset-2 hover:underline" />
              )}
              {type?.(document) && <span className="truncate text-xs font-medium text-ink">{type(document)}</span>}
              {document.note && <span className="truncate text-xs text-muted">{document.note}</span>}
              <span className="text-xs text-muted tabular-nums">{labels.added.replace("{date}", formatDate(locale, document.created_at.slice(0, 10)))}</span>
            </div>
            {canRemove(document) && (
              <form action={removeDocument.bind(null, document.id)} className="flex">
                <ConfirmButton question={labels.removeConfirm} className={xButtonClass}>
                  <span aria-hidden="true">×</span>
                  <span className="sr-only">
                    {labels.remove} {document.name}
                  </span>
                </ConfirmButton>
              </form>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

// Chips shown before "+N more".
const CHIPS = 3;

// The same files as small chips on one line (the maintenance log, costs, utilities), each with × to remove it where
// allowed: three at most, then "+N more" (labels.more), the browser's own disclosure, which shows the rest in place.
// preview: a name opens the file in a dialog over the page (with these texts) instead of the page's viewer or a tab.
export function DocumentChips({ documents, canRemove, labels, viewHref, preview }: Omit<Props, "labels"> & {
  labels: Props["labels"] & { more: string };
  preview?: { openNewTab: string; download: string };
}) {
  if (documents.length === 0) return <p className="text-sm font-normal text-muted">{labels.none}</p>;
  const nameClass = "min-w-0 truncate font-medium underline-offset-2 hover:underline";
  const chip = (document: DocumentRow) => (
    <li key={document.id} className="flex min-h-8 max-w-full items-center gap-1 rounded-full bg-surface-2 pr-1 pl-3 text-sm">
      {preview ? <DocumentPreview document={document} labels={preview} className={nameClass} /> : <DocumentName document={document} viewHref={viewHref} className={nameClass} />}
      {canRemove(document) && (
        <form action={removeDocument.bind(null, document.id)} className="flex">
          <ConfirmButton question={labels.removeConfirm} className={xButtonClass}>
            <span aria-hidden="true">×</span>
            <span className="sr-only">
              {labels.remove} {document.name}
            </span>
          </ConfirmButton>
        </form>
      )}
    </li>
  );
  const rest = documents.slice(CHIPS);
  return (
    <ul className="flex max-w-full flex-wrap gap-2">
      {documents.slice(0, CHIPS).map(chip)}
      {rest.length > 0 && (
        <li className="max-w-full">
          <details className="group">
            {/* "+2 more", gone once the rest show (a 40 px tap area around the 32 px chip). */}
            <summary className="relative flex min-h-8 cursor-pointer list-none items-center rounded-full bg-surface-2 px-3 text-sm font-medium text-muted before:absolute before:inset-x-0 before:-inset-y-1 hover:text-ink group-open:hidden [&::-webkit-details-marker]:hidden">
              {labels.more.replace("{n}", String(rest.length))}
            </summary>
            <ul className="flex max-w-full flex-wrap gap-2">{rest.map(chip)}</ul>
          </details>
        </li>
      )}
    </ul>
  );
}
