"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireMember } from "@/lib/auth";
import { isFeedKind } from "@/lib/calendar-feed";
import { makeCalendarFeed, saveCalendarChoices, turnOffCalendarFeed } from "@/lib/data/calendar";

const PAGE = "/settings/calendar";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// The link's secret: 32 random bytes, 43 characters that are safe in a web address.
const newToken = () => randomBytes(32).toString("base64url");

// Make my calendar link, or Make a new link (the old one stops at once): your own row only (its rules).
export async function makeCalendarLink(): Promise<void> {
  const member = await requireMember();
  await makeCalendarFeed({ userId: member.id }, newToken());
  revalidatePath(PAGE);
}

// Turn off: the link is gone, so calendars that use it get nothing more.
export async function turnOffCalendarLink(): Promise<void> {
  const member = await requireMember();
  await turnOffCalendarFeed({ userId: member.id });
  revalidatePath(PAGE);
}

// What it shows: the kinds switched on (any not known is refused). false: not saved.
export async function saveCalendarKinds(kinds: string[]): Promise<boolean> {
  const member = await requireMember();
  if (!Array.isArray(kinds) || !kinds.every(isFeedKind)) return false;
  const saved = await saveCalendarChoices({ userId: member.id }, { kinds: [...new Set(kinds)] }).catch(() => false);
  revalidatePath(PAGE);
  return saved;
}

// Which properties: the ones unticked, and whether properties added later are in. false: not saved.
export async function saveCalendarProperties(skipped: string[], addNew: boolean): Promise<boolean> {
  const member = await requireMember();
  if (!Array.isArray(skipped) || skipped.length > 1000 || !skipped.every((id) => typeof id === "string" && UUID.test(id)) || typeof addNew !== "boolean") return false;
  const saved = await saveCalendarChoices({ userId: member.id }, { skipped_property_ids: [...new Set(skipped)], add_new: addNew }).catch(() => false);
  revalidatePath(PAGE);
  return saved;
}
