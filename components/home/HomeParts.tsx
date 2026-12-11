// The pieces Home is built from, usable on the server and in the browser.
import Link from "next/link";

/** One row of cards, as many across as their column has room for (inside HOME_MAIN). */
export const CARD_ROW = "grid gap-3 @md:grid-cols-2 @3xl:grid-cols-4";

// With the activity card, from 1024 px: a main column, and the card at the top of a right column.
// From 1280 px that column holds half a year of squares: 474 px for them, plus the card's padding and
// the weekday names, which grow with the text size, as long as the main column keeps 20rem.
// Narrower, one column with the card right after the greeting (the order they are written in).
export const HOME_GRID = "grid gap-y-10 lg:grid-cols-[minmax(0,1fr)_clamp(22rem,46%,29rem)] xl:grid-cols-[minmax(20rem,1fr)_minmax(0,max(552px,4.875rem_+_474px))] lg:grid-rows-[auto_1fr] lg:gap-x-8";
export const HOME_ASIDE = "min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start";
export const HOME_MAIN = "@container min-w-0 space-y-10";

export function HomeSection({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-3 text-lg font-semibold tracking-tight">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** An empty list: what goes here, and the one thing to do about it. */
export function EmptyState({ title, text, href, action }: { title: string; text: string; href: string; action: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-field-border px-6 py-8 text-center">
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-sm text-muted">{text}</p>
      <Link href={href} className="btn-secondary mt-4 inline-flex px-5 py-2">
        {action}
      </Link>
    </div>
  );
}

export function LoadError({ what }: { what: string }) {
  return (
    <p role="alert" className="rounded-xl bg-subtle px-4 py-3 text-sm">
      Couldn&apos;t load {what}. Reload the page to try again.
    </p>
  );
}

export function CardRowSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div aria-hidden="true" className={CARD_ROW}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="panel glass-card h-28 animate-pulse p-4">
          <div className="h-5 w-16 rounded-full bg-subtle" />
          <div className="mt-3 h-4 w-4/5 rounded bg-subtle" />
          <div className="mt-3 h-3 w-3/5 rounded bg-subtle" />
        </div>
      ))}
    </div>
  );
}

export function HomeSkeleton() {
  return (
    <div role="status" aria-label="Loading your Home page" className={HOME_GRID}>
      <div aria-hidden="true" className="animate-pulse pt-2">
        <div className="h-9 w-56 rounded-md bg-subtle sm:h-12" />
        <div className="mt-5 flex gap-3">
          <div className="h-11 w-44 rounded-full bg-subtle" />
          <div className="h-11 w-28 rounded-full bg-subtle" />
        </div>
      </div>
      <div aria-hidden="true" className={HOME_ASIDE}>
        <div className="panel glass-card p-6 motion-safe:animate-pulse">
          <div className="flex items-center justify-between">
            <div className="h-6 w-20 rounded bg-subtle" />
            <div className="h-10 w-40 rounded-full bg-subtle" />
          </div>
          <div className="mt-5 grid grid-cols-3 gap-3">
            <div className="h-16 rounded bg-subtle" />
            <div className="h-16 rounded bg-subtle" />
            <div className="h-16 rounded bg-subtle" />
          </div>
          <div className="mt-6 h-36 rounded bg-subtle" />
          <div className="ml-auto mt-3 h-4 w-32 rounded bg-subtle" />
        </div>
      </div>
      <div className={`${HOME_MAIN} lg:col-start-1`}>
        <CardRowSkeleton />
        <CardRowSkeleton count={3} />
      </div>
    </div>
  );
}
