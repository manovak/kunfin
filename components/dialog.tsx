"use client";

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useAppSettings } from "@/components/app-settings";
import { ConfirmButton } from "@/components/form-parts";
import {
  buttonClass,
  buttonRowClass,
  buttonRowStartClass,
  confirmDialogClass,
  dangerButtonClass,
  errorTextClass,
  progressClass,
  progressSegmentClass,
  roundButtonClass,
  secondaryButtonClass,
  sectionTitleClass,
} from "@/lib/ui";

// For the form inside the open dialog: CloseDialog asks first when something was changed (its Cancel button);
// CloseDialogNow closes without asking (after a save); FooterRemove is the item's Remove, for DialogFooter's row.
const CloseDialog = createContext<() => void>(() => {});
const CloseDialogNow = createContext<() => void>(() => {});
const FooterRemove = createContext<ReactNode>(null);
// A view inside the dialog that Esc and × close first (a wizard's part open over its check): useDialogBack.
const DialogBack = createContext<(back: (() => void) | null) => void>(() => {});

// What Remove this cost, Delete reminder and the like run, and how they ask (verb: the red button's word).
type Remove = { action: (formData: FormData) => void | Promise<void>; question: string; label: string; verb?: "remove" | "delete" | "archive" };

// Every field of the forms in the dialog as one text, to tell whether anything changed since they were first touched.
// A file counts by its name and size.
function formState(root: HTMLElement) {
  const forms = [...root.querySelectorAll("form")];
  return JSON.stringify(forms.map((form) => [...new FormData(form)].map(([name, value]) => [name, typeof value === "string" ? value : `${value.name}:${value.size}`])));
}

// The page's body once in the browser (null on the server and while hydrating), where the dialogs are put.
const noChange = () => () => {};
export const useBody = () => useSyncExternalStore(noChange, () => document.body, () => null);

// The dialog itself: centred on a computer, a sheet from the bottom on a phone; add a max-w-* class. Its frame never
// scrolls (open: a column whose inside scrolls), so the scrollbar stays inside the rounded box.
export const dialogClass =
  "m-auto w-full overflow-hidden rounded-3xl bg-surface p-0 text-ink shadow-card backdrop:bg-shade/50 open:flex open:flex-col max-sm:mb-0 max-sm:max-w-none max-sm:rounded-b-none";
// A dialog in steps (DialogButton's steady): from sm 64 px from the top, not centred, so a taller step grows downwards.
const steadyDialogClass = "sm:mt-16 sm:mb-auto sm:max-h-5/6";

// A button that opens its form in the browser's own modal dialog: centred on a computer, a sheet from the bottom on a
// phone. The form is made when the dialog opens, fresh each time; a save closes it (useCloseWhenDone). Esc, ×, the
// form's Cancel and a phone's back gesture close it too, but once something was typed or picked they first ask
// "Discard your changes?". The fields are noted the first time a form is touched (after an Edit has loaded its
// values), so typing something and deleting it again doesn't count. label: the button's content (ariaLabel names it
// when that is only an icon); width: a max-w-* class. remove: the item's Remove, on the left of the form's Cancel and
// Save; it asks first and submits a form of its own (forms can't nest), outside the edit form. footerStart: more of the
// item's own buttons before Remove (End insurance), each opening a dialog of its own. steady: a dialog in steps, each of
// its own height: from sm it starts near the top instead of in the middle, and keeps its subtitle's line while there is
// none, so the title and progress bar stay put (on a phone it stays the sheet from the bottom).
// The dialogs sit at the end of the page (a portal), so a dialog opened from inside another dialog's form (New amount
// in a cost's Edit) is never a form inside a form; Esc closes only the dialog on top.
export function DialogButton({ label, ariaLabel, buttonClassName, title, subtitle, progress, steady = false, width, remove, footerStart, startOpen = false, onOpen, children }: {
  label: ReactNode;
  ariaLabel?: string;
  buttonClassName: string;
  title: string;
  subtitle?: string;
  progress?: { step: number; of: number }; // a dialog in steps: the bar under the title
  steady?: boolean;
  width: string;
  remove?: Remove;
  footerStart?: ReactNode;
  startOpen?: boolean; // open as the page arrives (Needs attention's Review of a former tenant)
  onOpen?: () => void; // told each time it opens (a dialog in steps keeps its step out here, for the title: back to the first)
  children: ReactNode;
}) {
  const { common } = useAppSettings();
  const body = useBody();
  const dialog = useRef<HTMLDialogElement>(null);
  const discard = useRef<HTMLDialogElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const noted = useRef<string | null>(null); // the fields when a form was first touched; null: not touched yet
  const inner = useRef<(() => void) | null>(null); // useDialogBack's: Esc and × go back there instead of closing
  const setInner = useCallback((back: (() => void) | null) => {
    inner.current = back;
  }, []);
  const [round, setRound] = useState(startOpen ? 1 : 0);
  const titleId = useId();
  const questionId = useId();
  const removeId = useId();
  // startOpen: shown once the dialog is on the page (the portal waits for the body).
  useEffect(() => {
    if (startOpen && body && !dialog.current?.open) dialog.current?.showModal();
  }, [startOpen, body]);
  const closeNow = useCallback(() => {
    discard.current?.close();
    dialog.current?.close();
  }, []);
  const changed = useCallback(() => noted.current !== null && content.current !== null && formState(content.current) !== noted.current, []);
  const ask = useCallback(() => (changed() ? discard.current?.showModal() : closeNow()), [changed, closeNow]);
  const open = () => {
    noted.current = null;
    onOpen?.();
    setRound((n) => n + 1);
    dialog.current?.showModal();
  };
  const note = (event: { target: EventTarget }) => {
    if (noted.current === null && content.current && event.target instanceof Element && event.target.closest("form")) {
      noted.current = formState(content.current);
    }
  };
  const dialogs = (
    <>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        // Esc and the back gesture: keep the dialog open and ask, when something was changed. React passes a dialog's
        // cancel on to the dialogs it was opened from; only its own counts here.
        onCancel={(event) => {
          if (event.target !== event.currentTarget) return;
          if (inner.current) {
            event.preventDefault();
            inner.current();
          } else if (changed()) {
            event.preventDefault();
            discard.current?.showModal();
          }
        }}
        className={`${dialogClass} ${width} ${steady ? steadyDialogClass : ""}`}
      >
        {/* The title and × stay in view; only what is under them scrolls (the form's footer sticks to its bottom). */}
        <div ref={content} onFocusCapture={note} onPointerDownCapture={note} className="flex min-h-0 flex-col">
          <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-5 md:px-6 md:pt-6">
            <div className="flex min-w-0 flex-col gap-0.5">
              {/* Focusable from code only: a dialog in steps moves focus here as each step opens. */}
              <h2 id={titleId} tabIndex={-1} className={`${sectionTitleClass} wrap-anywhere outline-none`}>
                {title}
              </h2>
              {(subtitle || steady) && <p className="min-h-5 text-sm wrap-anywhere text-muted">{subtitle}</p>}
            </div>
            <button type="button" onClick={() => (inner.current ? inner.current() : ask())} aria-label={common.close} className={`${roundButtonClass} -mt-1 -mr-1 bg-surface-2 text-ink hover:opacity-80`}>
              <span aria-hidden="true" className="text-xl">
                ×
              </span>
            </button>
          </div>
          {progress && (
            <div
              role="progressbar"
              aria-valuemin={1}
              aria-valuemax={progress.of}
              aria-valuenow={progress.step}
              aria-label={common.stepOf.replace("{step}", String(progress.step)).replace("{of}", String(progress.of))}
              className={`${progressClass} -mt-2 px-5 pb-5 md:px-6`}
            >
              {Array.from({ length: progress.of }, (_, i) => (
                <span key={i} className={progressSegmentClass(i < progress.step)} />
              ))}
            </div>
          )}
          {/* The scrolling part has no padding of its own: the footer, sticky at its bottom, may reach the edge. */}
          <div className="min-h-0 overflow-y-auto">
            <div className="flex flex-col gap-5 px-5 pb-5 md:px-6 md:pb-6">
              {round > 0 && (
                <CloseDialog key={round} value={ask}>
                  <DialogBack value={setInner}>
                    <CloseDialogNow value={closeNow}>
                      <FooterRemove
                        value={
                          (footerStart || remove) && (
                            <>
                              {footerStart}
                              {remove && (
                                <ConfirmButton form={removeId} question={remove.question} className={dangerButtonClass} verb={remove.verb}>
                                  {remove.label}
                                </ConfirmButton>
                              )}
                            </>
                          )
                        }
                      >
                        {children}
                      </FooterRemove>
                    </CloseDialogNow>
                  </DialogBack>
                </CloseDialog>
              )}
              {/* Once Remove is confirmed the window closes, also where the item stays on the page (a rent month). */}
              {remove && <form id={removeId} action={remove.action} onSubmit={closeNow} hidden />}
            </div>
          </div>
        </div>
      </dialog>
      <dialog ref={discard} role="alertdialog" aria-labelledby={questionId} className={confirmDialogClass}>
        <div className="flex flex-col gap-5">
          <p id={questionId} className="text-lg font-semibold">
            {common.discardQuestion}
          </p>
          <div className={buttonRowClass}>
            <button type="button" onClick={() => discard.current?.close()} className={secondaryButtonClass}>
              {common.keepEditing}
            </button>
            <button type="button" onClick={closeNow} className={dangerButtonClass}>
              {common.discard}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
  return (
    <>
      <button type="button" onClick={open} aria-label={ariaLabel} className={buttonClassName}>
        {label}
      </button>
      {body && createPortal(dialogs, body)}
    </>
  );
}

// A key that changes with each answer from a form's action (its state object). React resets a form after every save,
// a refused one too, and a <select> then goes back to the option it first mounted with, not its defaultValue now:
// keyed with this, it mounts again with what was picked.
const rounds = new WeakMap<object, number>();
let lastRound = 0;
// In the demo (DEMO_MODE=1), the button of something the demo switches off (account changes, people, files): greyed
// out, "Not in the demo" as its tooltip and for screen readers, and it opens nothing (lib/data refuses it as well).
export function LockedButton({ label, className }: { label: ReactNode; className: string }) {
  const { common } = useAppSettings();
  return (
    <span title={common.demo.off} className="inline-flex">
      <button type="button" disabled className={className}>
        {label}
        <span className="sr-only"> ({common.demo.off})</span>
      </button>
    </span>
  );
}

export function resetKey(state: object): number {
  const round = rounds.get(state) ?? ++lastRound;
  rounds.set(state, round);
  return round;
}

// While back is given, Esc, × and a phone's back gesture call it instead of closing the dialog (a wizard's part open over
// its check: they act as the part's Cancel), as Esc closes only the top window of an Edit.
export function useDialogBack(back: (() => void) | null) {
  const set = useContext(DialogBack);
  useEffect(() => {
    set(back);
    return () => set(null);
  });
}

// Closes the dialog the form is in, without asking (a company picked instead of added).
export const useCloseDialogNow = () => useContext(CloseDialogNow);

// Closes the dialog once its form's action reports done (without asking: it was saved).
export function useCloseWhenDone(state: { done?: boolean }) {
  const close = useContext(CloseDialogNow);
  useEffect(() => {
    if (state.done) close();
  }, [state.done, close]);
}

// Cancel (closes) and the save button, with the form's error above them; the dialog's remove, if it has one, on the
// left of the row (on a phone Cancel and Save side by side, the remove full width under them). danger: a red save
// (Cancel lease). A dialog in steps: back takes Cancel's place after its first step (cancel names it), and next makes
// the main button go on to the next step instead of saving; without save, Cancel alone (a first step its pick answers).
// In a form taller than the screen it stays at the bottom of the dialog while the fields scroll under it: it reaches
// out over the dialog's padding (-mx, -mb) with its own background, and its pb keeps the buttons off the edge.
export function DialogFooter({ failed, pending, save, cancel, danger = false, confirm, back, next }: {
  failed?: string;
  pending: boolean;
  save?: string;
  cancel: string;
  danger?: boolean;
  // The save asks first (a red button that changes data for good: Former tenants' Remove selected); its red answer is the verb.
  confirm?: { question: string; verb: "remove" | "delete" | "archive" };
  back?: () => void;
  next?: () => void;
}) {
  const close = useContext(CloseDialog);
  const remove = useContext(FooterRemove);
  return (
    <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-col gap-3 border-t border-rule bg-surface px-5 pt-4 pb-5 md:-mx-6 md:-mb-6 md:px-6 md:pb-6">
      {failed && (
        <p role="alert" className={errorTextClass}>
          {failed}
        </p>
      )}
      <div className={buttonRowClass}>
        {remove && <div className={buttonRowStartClass}>{remove}</div>}
        <button type="button" onClick={back ?? close} className={`${secondaryButtonClass} ${save ? "" : "col-span-2"}`}>
          {cancel}
        </button>
        {/* Keyed: Next must not become the save in place, or the click that shows the last step would also submit it. */}
        {!save ? null : next ? (
          <button key="next" type="button" onClick={next} className={buttonClass}>
            {save}
          </button>
        ) : confirm ? (
          <ConfirmButton question={confirm.question} verb={confirm.verb} className={dangerButtonClass}>
            {save}
          </ConfirmButton>
        ) : (
          <button key="save" type="submit" disabled={pending} className={danger ? dangerButtonClass : buttonClass}>
            {save}
          </button>
        )}
      </div>
    </div>
  );
}

// The footer of a window with nothing to save (a person's Edit in Settings → Members, whose changes each happen when
// confirmed): the window's remove on the left as in DialogFooter, and one Done that closes it (full width on a phone).
// onDone: what Done does instead of closing (the last step of turning on two-step sign-in also refreshes the page).
export function DialogDone({ done, onDone }: { done: string; onDone?: () => void }) {
  const close = useContext(CloseDialog);
  const remove = useContext(FooterRemove);
  return (
    <div className="sticky bottom-0 -mx-5 -mb-5 border-t border-rule bg-surface px-5 pt-4 pb-5 md:-mx-6 md:-mb-6 md:px-6 md:pb-6">
      <div className={buttonRowClass}>
        {remove && <div className={buttonRowStartClass}>{remove}</div>}
        <button type="button" onClick={onDone ?? close} className={`${buttonClass} col-span-2`}>
          {done}
        </button>
      </div>
    </div>
  );
}
