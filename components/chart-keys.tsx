"use client";

import type { KeyboardEvent, ReactNode } from "react";

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

// A chart is one stop for Tab: the arrow keys (and Home, End) move between its months or parts (data-chart-point), and
// the one with focus shows its tooltip, as hovering does (WCAG 2.1.1). Only the point last visited is in the tab order.
export function ChartKeys({ label, className, children }: { label: string; className: string; children: ReactNode }) {
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const points = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-chart-point]")];
    const at = points.indexOf(document.activeElement as HTMLElement);
    if (at === -1) return;
    const to = event.key === "Home" ? 0 : event.key === "End" ? points.length - 1 : event.key in STEP ? at + STEP[event.key] : null;
    if (to === null || to < 0 || to >= points.length) return;
    event.preventDefault();
    points[at].tabIndex = -1;
    points[to].tabIndex = 0;
    points[to].focus();
  };
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- the arrow keys move focus between the chart's points inside it
    <div role="group" aria-label={label} onKeyDown={move} className={className}>
      {children}
    </div>
  );
}
