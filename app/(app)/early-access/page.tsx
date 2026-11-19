import type { Metadata } from "next";
import { Suspense } from "react";
import EarlyAccess from "@/components/EarlyAccess";

export const metadata: Metadata = { title: "Early access · UniShare", robots: { index: false } };

/** After "Get early access" and signing in: records the interest (proxy.ts keeps this page for signed-in users). */
export default function EarlyAccessPage() {
  return (
    <Suspense fallback={<div className="mx-auto h-56 max-w-lg animate-pulse rounded-3xl bg-subtle" aria-hidden="true" />}>
      <EarlyAccess />
    </Suspense>
  );
}
