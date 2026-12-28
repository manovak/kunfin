"use client";

import { useActionState } from "react";
import { DialogButton, DialogFooter, useCloseWhenDone } from "@/components/dialog";
import type { Messages } from "@/lib/i18n/en";
import { smallButtonClass, warningClass } from "@/lib/ui";
import { PasswordField } from "../account/settings-forms";
import { turnOffTwoStep, type TwoStepOffState } from "./actions";

type Members = Messages["settings"]["members"];

// A person's Edit → Two-step sign-in → Turn off (administrators): over the Edit, a window with the check to call them
// first, your own password and a red Turn off. Once done the Edit's row says Off.
export function TurnOffTheirTwoStep({ t, m, cancel, userId, name }: { t: Messages["settings"]; m: Members; cancel: string; userId: string; name: string }) {
  return (
    <DialogButton label={m.twoStep.turnOff} buttonClassName={smallButtonClass} title={m.twoStep.title} subtitle={m.twoStep.subtitle.replace("{name}", name)} width="max-w-md">
      <TurnOffForm t={t} m={m} cancel={cancel} userId={userId} name={name} />
    </DialogButton>
  );
}

function TurnOffForm({ t, m, cancel, userId, name }: { t: Messages["settings"]; m: Members; cancel: string; userId: string; name: string }) {
  const [state, action, pending] = useActionState<TwoStepOffState, FormData>(turnOffTwoStep.bind(null, userId), {});
  useCloseWhenDone(state);
  const failed = state.error === "password" ? m.twoStep.wrongPassword : state.error ? m.twoStep.failed : undefined;
  return (
    <form noValidate action={action} className="flex flex-col gap-5">
      <p className={warningClass}>
        <b className="font-semibold">{m.twoStep.checkTitle.replace("{name}", name)}</b>
        {m.twoStep.check}
      </p>
      <PasswordField t={t} name="password" label={m.twoStep.password} autoComplete="current-password" />
      <DialogFooter failed={failed} pending={pending} save={m.twoStep.turnOff} cancel={cancel} danger />
    </form>
  );
}
