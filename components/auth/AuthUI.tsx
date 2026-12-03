// Small presentational pieces shared by the login, signup and password pages.

import type { AuthErrorDetails } from "@/lib/auth";

export function AuthCard({
  title,
  subtitle,
  children,
  footer,
  bare = false,
}: {
  title: string;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Inside the log in pop-up of the landing page: no heading and no frame of its own, the pop-up has them. */
  bare?: boolean;
}) {
  if (bare) {
    return (
      <div className="w-full">
        {children}
        {footer && <p className="mt-5 text-sm text-muted">{footer}</p>}
      </div>
    );
  }
  return (
    <div className="mx-auto w-full max-w-md">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
      {subtitle && <p className="mt-2 text-muted">{subtitle}</p>}
      <div className="panel mt-8 p-6 sm:p-8">{children}</div>
      {footer && <p className="mt-4 text-center text-sm text-muted">{footer}</p>}
    </div>
  );
}

export function Field({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: React.ReactNode;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">
        {label}
      </label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** aria + styling props for an input with an optional error. */
export function fieldProps(id: string, error?: string, hint?: string) {
  return {
    id,
    className: `field ${error ? "border-danger-border" : ""}`,
    "aria-invalid": error ? (true as const) : undefined,
    "aria-describedby": error ? `${id}-error` : hint ? `${id}-hint` : undefined,
  };
}

export function Alert({
  tone,
  children,
}: {
  tone: "error" | "success" | "info";
  children: React.ReactNode;
}) {
  const styles = {
    error: "border-danger-border bg-danger-soft",
    success: "border-success-border bg-success-soft",
    info: "border-foreground bg-subtle",
  }[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-xl border-l-4 px-4 py-3 text-sm ${styles}`}
    >
      {children}
    </div>
  );
}

/** Raw Supabase error fields, rendered only in development builds. */
export function DevErrorDetails({ details }: { details: AuthErrorDetails | null }) {
  if (process.env.NODE_ENV !== "development" || !details) return null;
  return (
    <div className="mt-2 rounded-lg border border-dashed border-danger-border bg-card px-3 py-2 font-mono text-xs leading-relaxed">
      <p className="mb-1 font-sans font-semibold text-muted">Dev only — Supabase error</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3">
        <dt className="text-muted">status</dt>
        <dd>{details.status ?? "—"}</dd>
        <dt className="text-muted">code</dt>
        <dd>{details.code ?? "—"}</dd>
        <dt className="text-muted">name</dt>
        <dd>{details.name ?? "—"}</dd>
        <dt className="text-muted">message</dt>
        <dd className="break-words">{details.message}</dd>
      </dl>
    </div>
  );
}

export function Divider({ label }: { label: string }) {
  return (
    <div className="my-5 flex items-center gap-3 text-xs font-medium uppercase tracking-wide text-muted">
      <span className="h-px flex-1 bg-border" />
      {label}
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
