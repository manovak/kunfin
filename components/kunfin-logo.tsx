import Image from "next/image";

const FILES = {
  logo: { light: "/brand/kunfin-logo.svg", dark: "/brand/kunfin-logo-dark.svg", width: 423, height: 112 },
  symbol: { light: "/brand/kunfin-symbol.svg", dark: "/brand/kunfin-symbol-dark.svg", width: 48, height: 48 },
} as const;

// The kunfin logo (symbol and name) or its symbol alone, in the version for the theme the app shows: both are in the
// page and the dark: variant (globals.css) shows one, so a Light or Dark picked in Settings counts, not only the
// device. className sets the height (h-8 = 32 px); the width follows. Plain files from public/brand, not optimized.
export function KunfinLogo({ kind = "logo", className }: { kind?: keyof typeof FILES; className: string }) {
  const file = FILES[kind];
  return (
    <>
      <Image src={file.light} alt="kunfin" width={file.width} height={file.height} unoptimized className={`w-auto dark:hidden ${className}`} />
      <Image src={file.dark} alt="kunfin" width={file.width} height={file.height} unoptimized className={`hidden w-auto dark:block ${className}`} />
    </>
  );
}
