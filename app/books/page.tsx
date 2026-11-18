import type { Metadata } from "next";
import { Suspense } from "react";
import BrowseView from "@/components/browse/BrowseView";
import CardSkeletons from "@/components/browse/CardSkeletons";

export const metadata: Metadata = { title: "Books · UniShare" };

export default function BooksPage() {
  return (
    <>
      <section className="pb-8 pt-2 sm:pb-10">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">Books</h1>
        <p className="mt-3 max-w-xl text-muted sm:text-lg">
          Textbooks and reading material shared by students and professors.
        </p>
      </section>
      <Suspense
        fallback={
          <div className="space-y-8">
            <div className="h-12 animate-pulse rounded-full bg-subtle" aria-hidden="true" />
            <CardSkeletons label="Loading books" />
          </div>
        }
      >
        <BrowseView
          lockedType="Book"
          scope="everyone"
          startOnMyUniversity={false}
          showRoleFilter={false}
          heading="All books"
          headingId="books"
          noun="books"
          empty={{
            title: "No books yet",
            text: "Be the first to upload one.",
            actionHref: "/upload?type=Book",
            actionLabel: "Upload a book",
          }}
        />
      </Suspense>
    </>
  );
}
