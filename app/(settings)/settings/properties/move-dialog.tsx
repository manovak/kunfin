"use client";

import { useActionState } from "react";
import { moveProperty, type MoveState } from "@/app/(app)/properties/actions";
import { DialogButton, DialogFooter, useCloseWhenDone } from "@/components/dialog";
import { Select } from "@/components/form-parts";
import type { Messages } from "@/lib/i18n/en";
import { noteClass, smallButtonClass } from "@/lib/ui";

type T = Messages["settings"]["propertyList"]["move"];

// Move, at the foot of a property's Edit beside Archive (Settings → Properties, administrators and owners of 2 or more
// companies): a window of its own, apart from Edit. Move to (the other companies you own; with one, it is picked), what
// goes along, and a red Move: the window is the question.
export function MoveDialog({ t, cancel, property, from, targets, buttonClassName = smallButtonClass }: {
  t: T;
  cancel: string;
  property: { id: string; street: string };
  from: string;
  targets: [string, string][];
  buttonClassName?: string; // a secondary button in a property's Edit footer
}) {
  return (
    <DialogButton label={t.button} buttonClassName={buttonClassName} title={t.title.replace("{street}", property.street)} width="max-w-md">
      <MoveForm t={t} cancel={cancel} id={property.id} from={from} targets={targets} />
    </DialogButton>
  );
}

function MoveForm({ t, cancel, id, from, targets }: { t: T; cancel: string; id: string; from: string; targets: [string, string][] }) {
  const [state, action, pending] = useActionState<MoveState, FormData>(moveProperty.bind(null, id), {});
  useCloseWhenDone(state);
  return (
    <form noValidate action={action} className="flex flex-col gap-4">
      <Select
        id={`move-${id}`}
        name="organizationId"
        label={t.to}
        options={targets}
        emptyLabel={t.choose}
        picked={targets.length === 1 ? targets[0][0] : undefined}
        hint={t.now.replace("{name}", from)}
        required
      />
      <div className={noteClass}>
        <p className="font-semibold">{t.what}</p>
        <ul className="list-disc pl-5">
          {t.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
      <DialogFooter failed={state.failed ? t.failed : undefined} pending={pending} save={t.save} cancel={cancel} danger />
    </form>
  );
}
