import Image from "next/image";
import { COMPANY_COLORS } from "@/lib/ui";

// "Example Estate" → EE, "Adriatic Homes d.o.o." → AH, "Kunfin" → KU: what a tile shows until the company has a logo.
export const initials = (name: string) => {
  const words = name.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? name).slice(0, 2)).toUpperCase();
};

// A company's colour (COMPANY_COLORS), by the order the companies were made, so adding one never changes another's.
export const colorOf = (companies: { id: string; created_at: string }[], id: string) => {
  const made = [...companies].sort((a, b) => a.created_at.localeCompare(b.created_at)).findIndex((c) => c.id === id);
  return COMPANY_COLORS[Math.max(0, made) % COMPANY_COLORS.length];
};

// A company as a tile (the rail, the menu's top left, Settings → Companies and its Edit): its logo on white, or its
// initials in white on its colour. className: its size, corners and text size.
export function CompanyTile({ name, logo, color, className }: { name: string; logo: string | null; color: string; className: string }) {
  return (
    <span aria-hidden="true" className={`relative flex shrink-0 items-center justify-center overflow-hidden font-bold text-on-company ${logo ? "bg-surface" : color} ${className}`}>
      {logo ? <Image src={logo} alt="" fill unoptimized sizes="96px" className="object-contain p-1" /> : initials(name)}
    </span>
  );
}
