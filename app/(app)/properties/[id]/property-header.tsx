"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import type { ReactNode } from "react";

// Overview (no segment below the property) gets the big photo header; every other tab the slim one, so on a phone its
// own content starts near the top. Both are made by the layout on the server.
export function PropertyHeader({ full, slim }: { full: ReactNode; slim: ReactNode }) {
  return useSelectedLayoutSegment() === null ? full : slim;
}
