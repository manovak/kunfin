import { getActor } from "@/lib/auth";
import { documentFile } from "@/lib/data/files";
import { fileResponse } from "@/lib/file-response";

// Opens a document: its property's members only (checked here, not just by the proxy), sent by kunfin itself and never
// kept by a shared cache, so a copied link opens nothing for anyone else. ?download: saved under its name instead.
export async function GET(request: Request, ctx: RouteContext<"/documents/[documentId]">) {
  const { documentId } = await ctx.params;
  const actor = await getActor();
  if (!actor) return new Response("Not signed in", { status: 401 });
  const file = await documentFile(actor, documentId);
  if (!file) return new Response("Not found", { status: 404 });
  return fileResponse(file, { name: file.name, download: new URL(request.url).searchParams.has("download") });
}
