import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import BrowseHeading from "@/components/browse/BrowseHeading";
import BrowseView from "@/components/browse/BrowseView";
import CardSkeletons from "@/components/browse/CardSkeletons";

// Search results change with every filter: keep them out of search engines (links are still followed).
export const metadata: Metadata = {
  title: "Browse materials · UniShare",
  robots: { index: false, follow: true },
};

export default function BrowsePage() {
  return (
    <>
      <BrowseHeading
        intro={
          <section className="@container pb-10 pt-6 sm:pb-14 sm:pt-12">
            <h1 className="max-w-3xl text-4xl font-semibold tracking-tight [overflow-wrap:anywhere] sm:@sm:text-6xl">
              Study smarter, together.
            </h1>
            <p className="mt-4 max-w-xl text-base text-muted sm:text-lg">
              Browse notes and lecture material shared by students and professors, then turn any
              document into summaries, quizzes, mind maps and more.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              {/* The same two buttons as on Home. */}
              <a href="#materials" className="btn-primary px-6 py-3">
                Browse materials
              </a>
              <Link href="/upload" className="btn-secondary px-6 py-3">
                Upload
              </Link>
            </div>
          </section>
        }
      />
      {/* The filters are in the URL, read in the browser. Signed-in users start on their
          university and don't see their own uploads here (those are under My uploads). */}
      <Suspense fallback={<BrowseFallback />}>
        <BrowseView scope="exceptMine" />
      </Suspense>
    </>
  );
}

function BrowseFallback() {
  return (
    <div className="space-y-8">
      <div className="h-12 animate-pulse rounded-full bg-subtle" aria-hidden="true" />
      <CardSkeletons />
    </div>
  );
}
