import { redirect } from "next/navigation";
import { requireMember } from "@/lib/auth";
import { DOCUMENT_BUCKET, getDocument } from "@/lib/documents";
import { createClient } from "@/lib/supabase/server";

// Opens a document: members only (checked here, not just by the proxy), then the browser is sent to a signed
// link that works for one minute, so a copied link soon stops working. ?download: saved under its name instead.
export async function GET(request: Request, ctx: RouteContext<"/documents/[documentId]">) {
  const { documentId } = await ctx.params;
  await requireMember();
  const document = await getDocument(documentId);
  if (!document) return new Response("Not found", { status: 404 });
  const supabase = await createClient();
  const download = new URL(request.url).searchParams.has("download");
  const { data, error } = await supabase.storage.from(DOCUMENT_BUCKET).createSignedUrl(document.path, 60, download ? { download: document.name } : undefined);
  if (error) return new Response("Could not open the document", { status: 502 });
  redirect(data.signedUrl);
}
