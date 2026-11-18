import type { Metadata } from "next";
import { Suspense } from "react";
import LibraryView from "@/components/LibraryView";

export const metadata: Metadata = { title: "Library · UniShare" };

// Signed-out visitors are sent to /login?next=/library by proxy.ts.
export default function LibraryPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Loading your Library…</p>}>
      <LibraryView />
    </Suspense>
  );
}
