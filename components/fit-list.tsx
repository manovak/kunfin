"use client";

import { useEffect, useRef, type ReactNode } from "react";

// A list in a box of fixed height that shows only the items that fit whole (Coming up). The CSS does the showing: one
// column, items never split, the rest flowing into columns beside it that are clipped. This marks those inert, so a
// keyboard or screen reader skips what can't be seen. It checks again after every render (a row done, a new one) and
// whenever the box or a row changes size (a narrower window, the font arriving).
export function FitList({ className, children }: { className: string; children: ReactNode }) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const box = list.current;
    if (!box) return;
    const items = Array.from(box.children).filter((item) => item instanceof HTMLElement);
    const mark = () => {
      for (const item of items) item.inert = item.offsetLeft >= box.clientWidth;
    };
    const observer = new ResizeObserver(mark);
    for (const element of [box, ...items]) observer.observe(element);
    return () => observer.disconnect();
  });
  return (
    <ul ref={list} className={`columns-1 overflow-clip *:break-inside-avoid ${className}`}>
      {children}
    </ul>
  );
}
