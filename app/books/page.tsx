import type { Metadata } from "next";
import BrowseMaterials from "@/components/BrowseMaterials";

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
      <BrowseMaterials
        lockedType="Book"
        showRoleFilter={false}
        heading="All books"
        headingId="books"
        empty={{
          title: "No books yet",
          text: "Be the first to upload one.",
          actionHref: "/upload?type=Book",
          actionLabel: "Upload a book",
        }}
      />
    </>
  );
}
