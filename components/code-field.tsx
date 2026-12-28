"use client";

import { useEffect, useId, useRef, useState } from "react";
import { codeBoxActiveClass, codeBoxClass, codeBoxErrorClass, codeBoxIdleClass, labelClass } from "@/lib/ui";

const LENGTH = 6;

// A 6-digit code (docs/ui.md, Codes): one real input over six boxes, so typing, pasting and the phone's one-time-code
// autofill all fill it, the number keyboard opens, and a screen reader hears one labelled field. focus: take the focus
// when it appears (the code step of sign-in, the second step of turning it on).
export function CodeField({ name, label, hint, invalid = false, focus = false }: { name: string; label: string; hint?: string; invalid?: boolean; focus?: boolean }) {
  const [value, setValue] = useState("");
  const [focused, setFocused] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const hintId = useId();
  useEffect(() => {
    if (focus) input.current?.focus();
  }, [focus]);
  const next = Math.min(value.length, LENGTH - 1);
  return (
    <label className={labelClass}>
      {label}
      <span className="relative grid grid-cols-6 gap-2">
        {Array.from({ length: LENGTH }, (_, i) => (
          <span key={i} aria-hidden="true" className={`${codeBoxClass} ${focused && i === next ? codeBoxActiveClass : invalid ? codeBoxErrorClass : codeBoxIdleClass}`}>
            {value[i] ?? ""}
          </span>
        ))}
        <input
          ref={input}
          name={name}
          value={value}
          onChange={(e) => setValue(e.target.value.replace(/\D/g, "").slice(0, LENGTH))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={LENGTH}
          required
          aria-invalid={invalid}
          aria-describedby={hint ? hintId : undefined}
          className="absolute inset-0 size-full cursor-text bg-transparent text-transparent caret-transparent outline-none selection:bg-transparent"
        />
      </span>
      {hint && (
        <span id={hintId} className="text-sm font-normal text-muted">
          {hint}
        </span>
      )}
    </label>
  );
}
