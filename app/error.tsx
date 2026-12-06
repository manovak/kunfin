"use client";

import { KunfinLogo } from "@/components/kunfin-logo";
import { ErrorView } from "@/components/status-views";

// An error the signed-in pages' own boundary can't catch (for example in their layout): the same page, on its own.
export default function RootError(props: { error: unknown; retry: () => void }) {
  return (
    <main className="flex flex-1 flex-col items-center gap-6 px-4 py-10">
      <KunfinLogo className="h-8" />
      <ErrorView {...props} />
    </main>
  );
}
