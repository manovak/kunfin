import type { ReactNode } from "react";
import { HelpLink } from "@/components/help-link";
import { ChevronRightIcon } from "@/components/icons";
import type { HowTo } from "@/lib/help";
import { textLinkClass } from "@/lib/ui";

// An empty section keeps its frame: a dashed box with one sentence, an optional hint below it and an optional action
// (beside the text on a wider screen, below it on a phone). help: the how-to for the section's task ("How-to: Add a
// lease ›", lib/help.ts howTo), under the text; it opens in Help, whose back link returns here.
export function EmptyState({ text, hint, action, help }: { text: string; hint?: string; action?: ReactNode; help?: HowTo | null }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-faint px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-col items-start gap-1">
        <p className={hint ? "font-semibold" : "text-muted"}>{text}</p>
        {hint && <p className="text-sm text-muted">{hint}</p>}
        {help && (
          <HelpLink href={help.href} className={`${textLinkClass} mt-1 inline-flex items-center gap-1 text-sm`}>
            {help.label}
            <ChevronRightIcon />
          </HelpLink>
        )}
      </div>
      {action}
    </div>
  );
}
