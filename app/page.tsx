import Link from "next/link";
import BrowseMaterials from "@/components/BrowseMaterials";

export default function BrowsePage() {
  return (
    <>
      <section className="pb-10 pt-6 sm:pb-14 sm:pt-12">
        <h1 className="max-w-3xl text-4xl font-semibold tracking-tight sm:text-6xl">
          Study smarter, together.
        </h1>
        <p className="mt-4 max-w-xl text-base text-muted sm:text-lg">
          Browse notes and lecture material shared by students and professors, then turn any
          document into summaries, quizzes, mind maps and more.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/upload" className="btn-primary px-6 py-3">
            Share a material
          </Link>
          <a href="#materials" className="btn-secondary px-6 py-3">
            Browse materials
          </a>
        </div>
      </section>
      {/* Signed-in users don't see their own uploads here; those are under My uploads. */}
      <BrowseMaterials scope="exceptMine" />
    </>
  );
}
