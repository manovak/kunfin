import { getActor } from "@/lib/auth";
import { propertyPhoto } from "@/lib/data/files";
import { fileResponse } from "@/lib/file-response";

// A property's photo, as for /documents/[id]: its members only (checked here, not just by the proxy), sent by kunfin
// itself and never kept by a shared cache, so a copied link opens nothing for anyone else.
export async function GET(_request: Request, ctx: RouteContext<"/properties/[id]/photo">) {
  const { id } = await ctx.params;
  const actor = await getActor();
  if (!actor) return new Response("Not signed in", { status: 401 });
  const photo = await propertyPhoto(actor, id);
  return photo ? fileResponse(photo) : new Response("Not found", { status: 404 });
}
