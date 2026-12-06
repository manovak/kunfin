import { KunfinLogo } from "@/components/kunfin-logo";
import { NotFoundView } from "@/components/status-views";

// An address that matches no page (outside the app's sidebar, so with the kunfin logo above it).
export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center gap-6 px-4 py-10">
      <KunfinLogo className="h-8" />
      <NotFoundView />
    </main>
  );
}
