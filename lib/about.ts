import { readFileSync } from "node:fs";
import path from "node:path";
import packageJson from "@/package.json";

// The app's name and version as people see them; the version comes from package.json, bumped with each release.
export const APP_NAME = "kunfin"; // written in lower case, like the logo
export const APP_VERSION = packageJson.version;

// The LICENSE file's paragraphs, its fixed-width lines joined again so they wrap on any screen. Server only: it reads
// the file next to package.json, which next.config.ts traces into every route (outputFileTracingIncludes).
let paragraphs: string[] | null = null;
export function licenseParagraphs(): string[] {
  paragraphs ??= readFileSync(path.join(process.cwd(), "LICENSE"), "utf8")
    .split(/\r?\n\s*\r?\n/)
    .map((paragraph) => paragraph.replace(/\s*\r?\n\s*/g, " ").trim())
    .filter(Boolean);
  return paragraphs;
}
