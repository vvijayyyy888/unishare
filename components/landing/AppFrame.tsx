/**
 * The window every product mockup sits in: a slim title bar with three dots and a
 * neutral address label, a thin border and a soft shadow, in the app's colours.
 */
export default function AppFrame({
  address,
  children,
  className = "",
}: {
  address: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`relative overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--frame-shadow)] ${className}`}>
      <div className="flex h-9 items-center gap-3 border-b border-border bg-background px-3.5" aria-hidden="true">
        <span className="flex gap-1.5">
          <i className="h-2.5 w-2.5 rounded-full bg-border" />
          <i className="h-2.5 w-2.5 rounded-full bg-border" />
          <i className="h-2.5 w-2.5 rounded-full bg-border" />
        </span>
        <span className="mx-auto max-w-[60%] truncate rounded-full bg-subtle px-3 py-0.5 text-[11px] font-medium text-muted">{address}</span>
        <span className="w-[42px]" />
      </div>
      <div className="relative">{children}</div>
    </div>
  );
}
