import { redirect } from "next/navigation";
import { requireMember } from "@/lib/auth";
import { DOCUMENT_BUCKET } from "@/lib/documents";
import { getOrganization } from "@/lib/organization";
import { createClient } from "@/lib/supabase/server";

// The company logo, as for a property's photo: members only (checked here, not just by the proxy), then the browser is
// sent to a signed link that works for one minute. ?v= in the address (see logoSrc) only stops an old logo being reused.
export async function GET() {
  await requireMember();
  const { logoPath } = await getOrganization();
  if (!logoPath) return new Response("Not found", { status: 404 });
  const supabase = await createClient();
  const { data, error } = await supabase.storage.from(DOCUMENT_BUCKET).createSignedUrl(logoPath, 60);
  if (error) return new Response("Could not open the logo", { status: 502 });
  redirect(data.signedUrl);
}
