import Link from "next/link";
import Logo from "@/components/Logo";

/**
 * Addresses with no page. It sits outside both layouts (no sidebar, no site
 * header), and Next.js sends it with every route, so it stays plain markup: the
 * only script is the logo's, which every page has.
 */
export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-border">
        <div className="mx-auto flex h-16 max-w-6xl items-center px-4 sm:px-6">
          <Link href="/" className="rounded-full">
            <Logo />
          </Link>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-3xl flex-1 px-4 py-16">
        <div className="rounded-2xl border border-dashed border-field-border px-6 py-12 text-center">
          <h1 className="text-xl font-semibold">Page not found</h1>
          <p className="mt-1 text-sm text-muted">There&apos;s no page at this address. Check the link, or start again from Browse.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Link href="/browse" className="btn-primary">
              Browse materials
            </Link>
            <Link href="/" className="btn-secondary">
              Home
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
