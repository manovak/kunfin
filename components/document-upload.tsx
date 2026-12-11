"use client";

import { useRef, useState, useTransition } from "react";
import { useAppSettings } from "@/components/app-settings";
import { LockedButton } from "@/components/dialog";
import { prepareDocumentUpload, saveDocument, type DocumentLink } from "@/app/(app)/documents/actions";
import { sendFile } from "@/lib/upload";
import { dropAreaClass, errorTextClass, smallButtonClass, xButtonClass } from "@/lib/ui";
import { parseDocumentMeta } from "@/lib/validate";

// wrongType, tooBig: with {name} for the file's name.
type Labels = { add: string; uploading: string; failed: string; wrongType: string; tooBig: string };
const ACCEPT = "application/pdf,image/jpeg,image/png";

// Why a file can't be added (not a PDF, JPG or PNG, or over 5 MB), naming it; null when it can.
function refusal(file: File, labels: Labels) {
  const checked = parseDocumentMeta({ name: file.name, size: file.size, type: file.type });
  return checked.ok ? null : labels[checked.error].replace("{name}", file.name);
}

// Each file goes from the browser to kunfin's own storage, at the place the server picked for it (lib/upload.ts), then
// gets its row. A file that breaks a limit is left
// out and named with why; the others are still added. On a failed upload it stops: left holds that file and the rest.
// note: the same one-line note on each (Add documents).
// extraRefused: the extra they are for isn't the property's (Add documents' For select says so); none was added.
export async function uploadDocuments(propertyId: string, link: DocumentLink, files: File[], labels: Labels, note = "") {
  const refused: string[] = [];
  for (const [index, file] of files.entries()) {
    const why = refusal(file, labels);
    if (why) {
      refused.push(why);
      continue;
    }
    const info = { name: file.name, size: file.size, type: file.type };
    const ticket = await prepareDocumentUpload(propertyId, link, info);
    if (!ticket.ok && "extraRefused" in ticket && ticket.extraRefused) return { refused, left: files.slice(index), extraRefused: true };
    if (!ticket.ok) {
      refused.push(labels[ticket.error].replace("{name}", file.name));
      continue;
    }
    const sent = await sendFile(ticket.path, file);
    const saved = !sent ? null : await saveDocument(propertyId, link, ticket.path, info, note);
    if (saved && !saved.ok && saved.extraRefused) return { refused, left: files.slice(index), extraRefused: true };
    if (!saved?.ok) return { refused: [...refused, labels.failed], left: files.slice(index) };
  }
  return { refused, left: [] };
}

function Errors({ errors }: { errors: string[] }) {
  return (
    errors.length > 0 && (
      <div role="alert" className="flex flex-col gap-1">
        {errors.map((error) => (
          <p key={error} className={errorTextClass}>
            {error}
          </p>
        ))}
      </div>
    )
  );
}

// Pick one or more files, added at once (uploadDocuments). link: the policy, home rental agreement or lease the files
// belong to.
export function DocumentUpload({ propertyId, link, labels }: { propertyId: string; link: DocumentLink; labels: Labels }) {
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const { demo } = useAppSettings();

  const upload = (files: File[]) =>
    startTransition(async () => {
      setErrors([]);
      const { refused } = await uploadDocuments(propertyId, link, files, labels);
      if (input.current) input.current.value = "";
      setErrors(refused);
    });

  if (demo) return <LockedButton label={labels.add} className={smallButtonClass} />; // the demo takes no files
  return (
    <div className="flex flex-col items-start gap-1.5">
      <label className={`${smallButtonClass} inline-flex cursor-pointer items-center has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand`}>
        {pending ? labels.uploading : labels.add}
        <input
          ref={input}
          type="file"
          multiple
          accept={ACCEPT}
          disabled={pending}
          onChange={(event) => event.target.files && upload(Array.from(event.target.files))}
          className="sr-only"
        />
      </label>
      <Errors errors={errors} />
    </div>
  );
}

// Files picked in a dialog's form and added when it is saved (the form calls uploadDocuments): each is checked at once,
// and one that breaks a limit is named with why and left out; a picked one can be dropped again with its ×. A hidden
// field holds their names, so the dialog asks before discarding them too. label: the button; with drop, a dashed area
// that files can be dropped on (or clicked to choose them), saying label, instead of the button.
export function FilesField({ label, labels, files, onChange, drop = false }: {
  label: string;
  labels: Labels & { remove: string };
  files: File[];
  onChange: (files: File[]) => void;
  drop?: boolean;
}) {
  const [refused, setRefused] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const { demo, common } = useAppSettings();
  const pick = (picked: File[]) => {
    setRefused(picked.map((file) => refusal(file, labels)).filter((why) => why !== null));
    onChange([...files, ...picked.filter((file) => refusal(file, labels) === null)]);
  };
  if (demo) {
    return (
      <div className="flex flex-col items-start gap-2">
        <input type="hidden" name="files" value="" />
        <LockedButton label={label} className={smallButtonClass} />
        <p className="text-xs text-muted">{common.demo.noFiles}</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-start gap-2">
      <input type="hidden" name="files" value={files.map((file) => file.name).join("/")} />
      {files.length > 0 && (
        <ul className="flex max-w-full flex-wrap gap-2">
          {files.map((file, index) => (
            <li key={`${index}-${file.name}`} className="flex min-h-8 max-w-full items-center gap-1 rounded-full bg-surface-2 pr-1 pl-3 text-sm">
              <span title={file.name} className="min-w-0 truncate font-medium">
                {file.name}
              </span>
              <button type="button" onClick={() => onChange(files.filter((_, i) => i !== index))} className={xButtonClass}>
                <span aria-hidden="true">×</span>
                <span className="sr-only">
                  {labels.remove} {file.name}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- a drop zone for dragged files; the keyboard uses the file field inside it */}
      <label
        onDragOver={(event) => {
          if (!drop) return;
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          if (!drop) return;
          event.preventDefault();
          setOver(false);
          pick(Array.from(event.dataTransfer.files));
        }}
        className={`has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand ${drop ? `flex min-h-28 w-full cursor-pointer items-center justify-center px-4 text-center text-sm font-semibold ${dropAreaClass(over)} ${over ? "text-on-brand-soft" : "text-muted hover:border-brand"}` : `${smallButtonClass} inline-flex cursor-pointer items-center`}`}
      >
        {label}
        <input
          type="file"
          multiple
          accept={ACCEPT}
          onChange={(event) => {
            pick(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
          className="sr-only"
        />
      </label>
      <Errors errors={refused} />
    </div>
  );
}
