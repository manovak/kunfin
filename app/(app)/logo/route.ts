import { getActor } from "@/lib/auth";
import { companyLogo } from "@/lib/data/files";
import { fileResponse } from "@/lib/file-response";
import { getOrganization } from "@/lib/organization";

// The company logo, as for a property's photo: its members only (checked here, not just by the proxy), sent by kunfin
// itself and never kept by a shared cache. ?v= in the address (see logoSrc) only stops an old logo being reused.
export async function GET() {
  const actor = await getActor();
  if (!actor) return new Response("Not signed in", { status: 401 });
  const { id } = await getOrganization();
  const logo = id ? await companyLogo(actor, id) : null;
  return logo ? fileResponse(logo) : new Response("Not found", { status: 404 });
}
