import { requireMember } from "@/lib/auth";
import { EMPTY_HOW_TOS, howTo, type HowTo } from "@/lib/help";
import { messages } from "@/lib/i18n";
import { companyPath, getOrganization } from "@/lib/organization";

// The how-to link for an empty page (EmptyState's help), in the signed-in member's language and the company's Help. Apart
// from lib/help.ts, which its tests read without a request.
export async function emptyHowTo(task: keyof typeof EMPTY_HOW_TOS): Promise<HowTo | null> {
  const member = await requireMember();
  return howTo(member.locale, companyPath(await getOrganization()), task, messages(member.locale).help.howTo);
}
