import type { Metadata } from "next";
import { APP_NAME } from "@/lib/about";
import { getMember } from "@/lib/auth";
import { browserLocale, messages } from "@/lib/i18n";
import type { Messages } from "@/lib/i18n/en";
import { getOrganization } from "@/lib/organization";

// Every page names itself in the browser tab, and a screen reader announces that name on each move (WCAG 2.2, 2.4.2):
// "Bills · Cedrova 7 · kunfin • Example Estate". The layouts add the end with title.template (app/(app)/layout.tsx and the
// ones that share it, a property's layout); a page gives only its own name, with titled().

// "kunfin • Example Estate" once signed in (the company from Settings → Companies → Edit, or the ORG_NAME setting).
export async function appTitle(): Promise<string> {
  if (!(await getMember())) return APP_NAME; // the layout sends a visitor away; no company name before that
  const { name } = await getOrganization();
  return name ? `${APP_NAME} • ${name}` : APP_NAME;
}

// A page's generateMetadata: its name, in the language of whoever is looking (the browser's before sign-in).
export function titled(pick: (t: Messages) => string): () => Promise<Metadata> {
  return async () => ({ title: pick(messages((await getMember())?.locale ?? (await browserLocale()))) });
}
