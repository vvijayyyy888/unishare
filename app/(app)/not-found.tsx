import Link from "next/link";

/** notFound() inside the app (for example an admin page for someone who isn't one). */
export default function AppNotFound() {
  return (
    <div className="rounded-2xl border border-dashed border-field-border px-6 py-12 text-center">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <p className="mt-1 text-sm text-muted">This page may have been moved, or the link is wrong.</p>
      <Link href="/browse" className="btn-primary mt-4 inline-block">
        Back to Browse
      </Link>
    </div>
  );
}
