import type { Metadata } from "next";
import { Suspense } from "react";
import UploadForm from "@/components/UploadForm";

export const metadata: Metadata = { title: "Upload · UniShare" };

export default function UploadPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Upload a material</h1>
      <p className="mt-2 mb-8 text-muted">
        Share notes, handouts or lecture slides so others can study them with AI tools.
      </p>
      {/* The form reads ?type= (e.g. /upload?type=Book) with useSearchParams. */}
      <Suspense fallback={<div className="panel h-[34rem] animate-pulse" aria-busy="true" aria-label="Loading form" />}>
        <UploadForm />
      </Suspense>
    </div>
  );
}
