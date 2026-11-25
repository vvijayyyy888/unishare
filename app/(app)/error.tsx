"use client"; // Error boundaries must be Client Components

import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  // Production redacts server error messages; show them only in development.
  const detail = process.env.NODE_ENV === "development" && error instanceof Error ? error.message : null;

  return (
    <div className="rounded-2xl border border-dashed border-field-border px-6 py-12 text-center">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="mt-1 text-sm text-muted">{detail ?? "We couldn't load this page. Please try again."}</p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={() => retry()} className="btn-primary">
          Try again
        </button>
        <Link href="/browse" className="btn-secondary">
          Back to Browse
        </Link>
      </div>
    </div>
  );
}
