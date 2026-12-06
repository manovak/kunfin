import { redirect } from "next/navigation";
import { requireMember } from "@/lib/auth";
import { DOCUMENT_BUCKET } from "@/lib/documents";
import { getProperty } from "@/lib/properties";
import { createClient } from "@/lib/supabase/server";

// A property's photo, as for /documents/[id]: members only (checked here, not just by the proxy), then the browser
// is sent to a signed link that works for one minute, so a copied link soon stops working.
export async function GET(_request: Request, ctx: RouteContext<"/properties/[id]/photo">) {
  const { id } = await ctx.params;
  await requireMember();
  const property = await getProperty(id);
  if (!property?.photo_path) return new Response("Not found", { status: 404 });
  const supabase = await createClient();
  const { data, error } = await supabase.storage.from(DOCUMENT_BUCKET).createSignedUrl(property.photo_path, 60);
  if (error) return new Response("Could not open the photo", { status: 502 });
  redirect(data.signedUrl);
}
