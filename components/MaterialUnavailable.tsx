import Link from "next/link";

/**
 * Shown for any material someone can't open: deleted, someone else's private
 * one, hidden or removed by moderation, or a wrong link. The cases look the
 * same on purpose, and nothing about the material (title, file name) is shown,
 * so its existence isn't revealed.
 */
export default function MaterialUnavailable() {
  return (
    <div className="mx-auto max-w-xl rounded-3xl border border-dashed border-field-border px-6 py-14 text-center">
      <span aria-hidden="true" className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-subtle">
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="5" y="10.5" width="14" height="10" rx="2" />
          <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
        </svg>
      </span>
      <h1 className="mt-4 text-xl font-semibold">This material is no longer available</h1>
      <p className="mt-2 text-sm text-muted">
        It may be private, it may have been removed or deleted, or the link may be wrong. If it&apos;s yours, log in with the
        account that uploaded it.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Link href="/browse" className="btn-primary">
          Back to Browse
        </Link>
        <Link href="/login" className="btn-secondary">
          Log in
        </Link>
      </div>
    </div>
  );
}
