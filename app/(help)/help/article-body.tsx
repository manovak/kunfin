import Link from "next/link";
import { Fragment } from "react";
import { boldParts, linkParts, type HelpBlock } from "@/lib/help";
import { cardClass, noteClass, stepNumberClass, textLinkClass } from "@/lib/ui";

// A line of a how-to: its **bold** parts in bold and its [links](/help/…) to other how-tos (in this company: base);
// everything else stays plain text.
export function HelpLine({ text, base }: { text: string; base: string }) {
  return linkParts(text).map((part, i) =>
    typeof part === "string" ? (
      <Fragment key={i}>{boldParts(part).map((bit, j) => (j % 2 === 1 ? <strong key={j} className="font-semibold">{bit}</strong> : bit))}</Fragment>
    ) : (
      <Link key={i} href={part.href.startsWith("/help") ? `${base}${part.href}` : part.href} className={textLinkClass}>
        {part.text}
      </Link>
    ),
  );
}

// A how-to's body: its steps numbered in a card (stepNumberClass), points as a list, paragraphs, and its note
// (noteClass, Good to know) last.
export function HelpBlocks({ blocks, base }: { blocks: HelpBlock[]; base: string }) {
  return blocks.map((block, i) => {
    if (block.kind === "steps")
      return (
        <ol key={i} className={`${cardClass} gap-4`}>
          {block.items.map((item, j) => (
            <li key={j} className="flex items-start gap-3.5">
              <span className={stepNumberClass} aria-hidden="true">
                {j + 1}
              </span>
              <span className="min-w-0 pt-0.5">
                <HelpLine text={item} base={base} />
              </span>
            </li>
          ))}
        </ol>
      );
    if (block.kind === "ul")
      return (
        <ul key={i} className="flex list-disc flex-col gap-1.5 pl-5">
          {block.items.map((item, j) => (
            <li key={j}>
              <HelpLine text={item} base={base} />
            </li>
          ))}
        </ul>
      );
    if (block.kind === "note")
      return (
        <p key={i} className={noteClass}>
          <span>
            <HelpLine text={block.text} base={base} />
          </span>
        </p>
      );
    return (
      <p key={i}>
        <HelpLine text={block.text} base={base} />
      </p>
    );
  });
}
