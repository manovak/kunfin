"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState, useTransition, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useAppSettings } from "@/components/app-settings";
import { dialogClass, LockedButton, useBody } from "@/components/dialog";
import { BuildingIcon } from "@/components/icons";
import type { Messages } from "@/lib/i18n/en";
import { CENTRED, FRAMES, dragPlace, photoWindow, safeWindow, type PhotoPlace } from "@/lib/photo";
import { sendFile } from "@/lib/upload";
import {
  buttonClass,
  buttonRowClass,
  buttonRowStartClass,
  dropAreaClass,
  errorTextClass,
  labelClass,
  roundButtonClass,
  secondaryButtonClass,
  sectionTitleClass,
  smallButtonClass,
} from "@/lib/ui";
import { preparePhotoUpload } from "./actions";

const MAX_SIDE = 2400; // px; a phone photo shrinks to a few hundred KB

type Labels = Messages["property"]["photo"];
// What a picture field says (the property's photo, the company logo).
type ImageLabels = Pick<Labels, "label" | "choose" | "change" | "remove" | "hint" | "uploading" | "failed" | "wrongType">;
type Ticket = { ok: false } | { ok: true; path: string };

// The picture redrawn at most maxSide px wide or tall, upright: a JPEG, or a PNG (a logo keeps its transparent background).
async function shrinkImage(file: File, maxSide: number, type: "image/jpeg" | "image/png"): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("encode"))), type, 0.85));
}

// One picture on a form (a property's photo, the company logo). A picked picture is shrunk in the browser and goes
// to kunfin's own storage at the place prepare picked (lib/upload.ts); the hidden field (name) then tells the save to
// keep the current one ("keep"), remove it ("") or use the new path. current: the saved one's address, or null.
// keepPng: a PNG stays a PNG; anything else becomes a JPEG. frame, fit: the preview's size and how the picture fills it.
// middle: more buttons between Change and Remove while there is a picture (Position photo), given its address;
// onPicked, onRemoved: after a new one is in (its address), or it is removed. A picture can also be dropped on the
// field's dashed box.
export function ImageField({ name, current, maxSide, keepPng = false, prepare, t, placeholder, frame, fit, middle, onPicked, onRemoved }: {
  name: string;
  current: string | null;
  maxSide: number;
  keepPng?: boolean;
  prepare: (size: number, png: boolean) => Promise<Ticket>;
  t: ImageLabels;
  placeholder: ReactNode;
  frame: string;
  fit: string;
  middle?: (preview: string) => ReactNode;
  onPicked?: (preview: string) => void;
  onRemoved?: () => void;
}) {
  const [value, setValue] = useState("keep");
  const [over, setOver] = useState(false);
  const [preview, setPreview] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const { demo, common } = useAppSettings(); // the demo takes no files

  const pick = (file: File) =>
    startTransition(async () => {
      setError(null);
      if (file.type !== "image/jpeg" && file.type !== "image/png") return setError(t.wrongType);
      const png = keepPng && file.type === "image/png";
      try {
        const blob = await shrinkImage(file, maxSide, png ? "image/png" : "image/jpeg");
        const ticket = await prepare(blob.size, png);
        if (!ticket.ok) return setError(t.failed);
        if (!(await sendFile(ticket.path, blob))) return setError(t.failed);
        const shown = URL.createObjectURL(blob);
        setValue(ticket.path);
        setPreview(shown);
        onPicked?.(shown);
      } catch {
        setError(t.failed);
      }
    });

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">{t.label}</span>
      <input type="hidden" name={name} value={value} />
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- a drop zone for a dragged file; the keyboard uses its Choose button */}
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          const file = event.dataTransfer.files[0];
          if (file && !pending && !demo) pick(file);
        }}
        className={`flex flex-wrap items-center gap-4 p-4 ${dropAreaClass(over)}`}
      >
        <div className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-surface-2 text-faint ${frame}`}>
          {preview ? <Image src={preview} alt="" fill unoptimized sizes="144px" className={fit} /> : placeholder}
        </div>
        <div className="flex min-w-0 flex-1 basis-48 flex-col items-start gap-2">
          <div className="flex flex-wrap gap-2">
            {demo ? (
              <LockedButton label={preview ? t.change : t.choose} className={smallButtonClass} />
            ) : (
              <label className={`${smallButtonClass} inline-flex cursor-pointer items-center has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand`}>
                {pending ? t.uploading : preview ? t.change : t.choose}
                <input
                  type="file"
                  accept="image/jpeg,image/png"
                  disabled={pending}
                  onChange={(event) => event.target.files?.[0] && pick(event.target.files[0])}
                  className="sr-only"
                />
              </label>
            )}
            {preview && !pending && middle?.(preview)}
            {preview && !pending && (
              <button
                type="button"
                onClick={() => {
                  setValue("");
                  setPreview(null);
                  onRemoved?.();
                }}
                className={smallButtonClass}
              >
                {t.remove}
              </button>
            )}
          </div>
          <p className="text-xs text-muted">{demo ? common.demo.noFiles : t.hint}</p>
        </div>
      </div>
      {error && (
        <p role="alert" className={errorTextClass}>
          {error}
        </p>
      )}
    </div>
  );
}

// The property's one photo, in its Edit (the Photo row), saved by savePropertyPhoto. hasPhoto: it already has one, shown
// through /properties/[id]/photo. place: where it sits in the header, saved with the property (photoX, photoY,
// photoZoom); a new photo starts centred and opens Position photo by itself.
export function PhotoField({ propertyId, hasPhoto, place: saved, t }: { propertyId: string; hasPhoto: boolean; place: PhotoPlace; t: Labels }) {
  const [place, setPlace] = useState(saved);
  const [picked, setPicked] = useState(0);
  return (
    <>
      <input type="hidden" name="photoX" value={place.x} />
      <input type="hidden" name="photoY" value={place.y} />
      <input type="hidden" name="photoZoom" value={place.zoom} />
      <ImageField
        name="photo"
        current={hasPhoto ? `/properties/${propertyId}/photo` : null}
        maxSide={MAX_SIDE}
        prepare={(size) => preparePhotoUpload(propertyId, size)}
        t={t}
        placeholder={<BuildingIcon />}
        frame="h-24 w-36"
        fit="object-cover"
        middle={(src) => <PositionPhoto src={src} place={place} onSave={setPlace} picked={picked} t={t} />}
        onPicked={() => {
          setPlace(CENTRED);
          setPicked((n) => n + 1);
        }}
        onRemoved={() => setPlace(CENTRED)}
      />
    </>
  );
}

// Position photo: its button, and its dialog over the property's form (at the end of the page, so it is no form inside
// the form). It opens from the button, and by itself after a new photo is picked (picked counts them). Its editor is
// made fresh each time it opens, from the place so far.
function PositionPhoto({ src, place, onSave, picked, t }: { src: string; place: PhotoPlace; onSave: (place: PhotoPlace) => void; picked: number; t: Labels }) {
  const body = useBody();
  const dialog = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState(0);
  const titleId = useId();
  useEffect(() => {
    if (picked > 0) dialog.current?.showModal();
  }, [picked]);
  const close = () => dialog.current?.close();
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpened((n) => n + 1);
          dialog.current?.showModal();
        }}
        className={smallButtonClass}
      >
        {t.position}
      </button>
      {body &&
        createPortal(
          <dialog ref={dialog} aria-labelledby={titleId} className={`${dialogClass} max-w-2xl`}>
            <div className="flex min-h-0 flex-col gap-5 overflow-y-auto p-5 md:p-6">
              <div className="flex items-start justify-between gap-3">
                <h2 id={titleId} className={sectionTitleClass}>
                  {t.position}
                </h2>
                <button type="button" onClick={close} aria-label={t.close} className={`${roundButtonClass} -mt-1 -mr-1 bg-surface-2 text-ink hover:opacity-80`}>
                  <span aria-hidden="true" className="text-xl">
                    ×
                  </span>
                </button>
              </div>
              <PositionEditor
                key={`${picked}-${opened}`}
                src={src}
                place={place}
                t={t}
                onCancel={close}
                onSave={(chosen) => {
                  onSave(chosen);
                  close();
                }}
              />
            </div>
          </dialog>,
          body,
        )}
    </>
  );
}

// A drag (or arrow key) step, as a share of the frame.
const STEP = 0.02;
const KEYS: Record<string, [number, number]> = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] };

// The photo in the header's shape on a computer (FRAMES.preview), under the header's dark fade, where it follows a drag
// or the arrow keys, zoomed with the slider; a dashed line marks what every screen shows (safeWindow). Center puts the
// middle of the photo in the middle; Save position hands the place on (the form saves it), Cancel leaves it.
function PositionEditor({ src, place, t, onCancel, onSave }: { src: string; place: PhotoPlace; t: Labels; onCancel: () => void; onSave: (place: PhotoPlace) => void }) {
  const [draft, setDraft] = useState(place);
  const [photo, setPhoto] = useState<number | null>(null); // its width / height, once it has loaded
  const drag = useRef<{ x: number; y: number; from: PhotoPlace; width: number; height: number } | null>(null);
  const zoomId = useId();
  const shown = photo && photoWindow(photo, FRAMES.preview, draft);
  const safe = photo && safeWindow(photo, draft);
  // The dashed line in the frame's own terms, 0–100 across and down.
  const line = shown && safe && {
    x: ((safe.left - shown.left) / shown.width) * 100,
    y: ((safe.top - shown.top) / shown.height) * 100,
    width: (safe.width / shown.width) * 100,
    height: (safe.height / shown.height) * 100,
  };
  const nudge = (event: KeyboardEvent) => {
    const step = KEYS[event.key];
    if (!step || !photo) return;
    event.preventDefault();
    setDraft(dragPlace(draft, photo, FRAMES.preview, step[0], step[1]));
  };
  return (
    <div className="flex flex-col gap-4">
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- the photo is dragged into place, or moved with the arrow keys (WCAG 2.5.7) */}
      <div
        role="application"
        aria-label={t.positionArea}
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- reached with Tab to move the photo with the arrow keys
        tabIndex={0}
        onKeyDown={nudge}
        onPointerDown={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { x: event.clientX, y: event.clientY, from: draft, width: box.width, height: box.height };
        }}
        onPointerMove={(event) => {
          const from = drag.current;
          if (!from || !photo) return;
          setDraft(dragPlace(from.from, photo, FRAMES.preview, (event.clientX - from.x) / from.width, (event.clientY - from.y) / from.height));
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        className="relative isolate aspect-3/1 w-full cursor-grab touch-none overflow-hidden rounded-b-3xl bg-shade select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand active:cursor-grabbing"
      >
        <Image
          src={src}
          alt=""
          fill
          unoptimized
          sizes="768px"
          draggable={false}
          onLoad={(event) => setPhoto(event.currentTarget.naturalWidth / event.currentTarget.naturalHeight)}
          className={`pointer-events-none -z-10 photo-fit photo-x-${draft.x} photo-y-${draft.y} photo-zoom-${draft.zoom}`}
        />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-linear-to-r from-shade/80 via-shade/40 via-40% to-shade/0 to-70%" />
        {line && (
          <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full">
            <rect x={line.x} y={line.y} width={line.width} height={line.height} fill="none" strokeWidth="3" vectorEffect="non-scaling-stroke" className="stroke-shade" />
            <rect x={line.x} y={line.y} width={line.width} height={line.height} fill="none" strokeWidth="1.5" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" className="stroke-on-photo" />
          </svg>
        )}
      </div>
      <p className="text-sm text-muted">{t.positionHint}</p>
      <div className={labelClass}>
        <label htmlFor={zoomId} className="flex items-center justify-between gap-3">
          {t.zoom}
          <span className="text-muted tabular-nums">{draft.zoom}%</span>
        </label>
        <input
          id={zoomId}
          type="range"
          min={100}
          max={200}
          step={1}
          value={draft.zoom}
          onChange={(event) => setDraft({ ...draft, zoom: Number(event.target.value) })}
          className="h-10 w-full accent-brand"
        />
      </div>
      <div className={`${buttonRowClass} border-t border-rule pt-4`}>
        <div className={buttonRowStartClass}>
          <button type="button" onClick={() => setDraft({ ...draft, x: 50, y: 50 })} className={secondaryButtonClass}>
            {t.center}
          </button>
        </div>
        <button type="button" onClick={onCancel} className={secondaryButtonClass}>
          {t.cancel}
        </button>
        <button type="button" onClick={() => onSave(draft)} className={buttonClass}>
          {t.savePosition}
        </button>
      </div>
    </div>
  );
}
