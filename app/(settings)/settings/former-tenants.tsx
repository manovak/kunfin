"use client";

import { useActionState } from "react";
import { useAppSettings } from "@/components/app-settings";
import { DialogButton, DialogFooter, useCloseWhenDone } from "@/components/dialog";
import { FileIcon } from "@/components/icons";
import type { Messages } from "@/lib/i18n/en";
import { formatDate, plural } from "@/lib/i18n/locale";
import type { TenantReview } from "@/lib/tenant-review";
import { capsLabelClass, choiceClass, secondaryButtonClass, settingRowClass, smallButtonClass, tagClass } from "@/lib/ui";
import { keepTenantData, removeTenantData } from "./personal-actions";

type T = Messages["settings"]["personal"];

// Former tenants (Settings → Backup & Export → Personal data, administrators): a row per person due, as every list in
// kunfin; Review opens their own window (open: the person Needs attention's Review came for).
export function FormerTenants({ t, tenants, open }: { t: T; tenants: TenantReview[]; open: string | null }) {
  const { locale } = useAppSettings();
  return (
    <ul>
      {tenants.map((r) => {
        const left = t.left.replace("{property}", r.property).replace("{date}", formatDate(locale, r.left));
        const what = [r.details.map((d) => t.details[d]).join(", "), r.documents.length > 0 && plural(locale, r.documents.length, t.documentCount)].filter(Boolean).join(" · ");
        return (
          <li key={r.id} className={settingRowClass}>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold break-words">{r.name}</span>
              <span className="block text-sm text-muted">{left}</span>
              <span className="block text-sm text-muted">{what}</span>
            </span>
            <DialogButton
              label={t.review}
              ariaLabel={`${t.review}: ${r.name}`}
              buttonClassName={smallButtonClass}
              title={r.name}
              subtitle={left}
              width="max-w-lg"
              startOpen={open === r.id}
              footerStart={
                <button
                  type="submit"
                  formNoValidate
                  formAction={keepTenantData.bind(null, r.id, r.leaseId, { contacts: r.details.length > 0, documents: r.documents.length > 0 })}
                  className={secondaryButtonClass}
                >
                  {t.keep}
                </button>
              }
            >
              <ReviewForm t={t} review={r} />
            </DialogButton>
          </li>
        );
      })}
    </ul>
  );
}

// One person's window: Contact details (ticked) and Lease documents (unticked: tick only what goes), what is due of each;
// Remove selected asks first, Keep 1 more year (bottom left) postpones it all.
function ReviewForm({ t, review: r }: { t: T; review: TenantReview }) {
  const { locale } = useAppSettings();
  const [state, formAction, pending] = useActionState(removeTenantData.bind(null, r.id, r.leaseId), {});
  useCloseWhenDone(state);
  return (
    <form action={formAction} className="flex flex-col gap-5">
      {r.details.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className={capsLabelClass}>{t.contacts}</p>
          <label className={choiceClass}>
            <input type="checkbox" name="contacts" defaultChecked className="size-4 shrink-0 accent-brand" />
            <span className="min-w-0 flex-1">{t.contactsLabel}</span>
            <span className="flex flex-wrap gap-1.5">
              {r.details.map((d) => (
                <span key={d} className={tagClass}>
                  {t.details[d]}
                </span>
              ))}
            </span>
          </label>
        </div>
      )}
      {r.documents.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className={capsLabelClass}>{t.documents}</p>
          {r.documents.map((d) => (
            <label key={d.id} className={choiceClass}>
              <input type="checkbox" name="document" value={d.id} className="size-4 shrink-0 accent-brand" />
              <span className="shrink-0 text-faint *:size-4">
                <FileIcon />
              </span>
              <span className="min-w-0 flex-1 break-words">
                {d.name} <span className="text-sm font-normal text-muted">· {t.added.replace("{date}", formatDate(locale, d.added))}</span>
              </span>
            </label>
          ))}
          <p className="text-sm text-muted">{t.documentsHint}</p>
        </div>
      )}
      <p className="text-sm text-muted">{t.keepNote}</p>
      <DialogFooter
        failed={state.error && t.errors[state.error]}
        pending={pending}
        save={t.removeSelected}
        cancel={t.cancel}
        confirm={{ question: t.question.replace("{name}", r.name), verb: "remove" }}
      />
    </form>
  );
}
