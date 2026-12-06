import { headers } from "next/headers";
import { en, type Messages } from "./en";
import { hr } from "./hr";
import { pickLocale, type Locale } from "./locale";

const dictionaries: Record<Locale, Messages> = { en, hr };

export function messages(locale: Locale): Messages {
  return dictionaries[locale];
}

// What extras are called when added, in every language: new ones are numbered on from these (lib/extras.ts extraNumbers).
export const EXTRA_WORDS = Object.values(dictionaries).map((m) => m.property.extraNames);

// Before sign-in the only hint is the browser's language.
export async function browserLocale(): Promise<Locale> {
  return pickLocale((await headers()).get("accept-language"));
}
