import Link from "next/link";

export default function NotFound() {
  return (
    <div className="rounded-2xl border border-dashed border-field-border px-6 py-12 text-center">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <p className="mt-1 text-sm text-muted">
        This material may have been deleted, or the link is wrong.
      </p>
      <Link href="/" className="btn-primary mt-4 inline-block">
        Back to Browse
      </Link>
    </div>
  );
}
