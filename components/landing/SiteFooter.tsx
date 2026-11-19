import { cacheLife } from "next/cache";
import Link from "next/link";
import IntentLink from "./IntentLink";
import ThemeToggle from "@/components/ThemeToggle";
import { fill, landing } from "@/lib/landing";
import { CONTACT_EMAIL, OPERATOR_NAME } from "@/lib/site";
import InlineText from "./InlineText";

const t = landing.footer;

/**
 * The current year for the copyright line. Cached and refreshed daily, so the
 * pages stay static (prerendered) and still show the new year within a day.
 */
async function currentYear() {
  "use cache";
  cacheLife("days");
  return new Date().getFullYear();
}

const linkClass = "rounded text-sm text-muted transition-colors hover:text-foreground hover:underline underline-offset-4";

function Todo({ children }: { children: React.ReactNode }) {
  return <strong className="font-semibold text-danger">{children}</strong>;
}

function SupportLinks() {
  const s = t.columns.support;
  return (
    <>
      <li>
        {CONTACT_EMAIL ? (
          <a href={`mailto:${CONTACT_EMAIL}`} className={linkClass}>
            {s.contact}
          </a>
        ) : (
          <span className="text-sm">
            {s.contact}: <Todo>{t.todoContact}</Todo>
          </span>
        )}
      </li>
      <li>
        <Link href={s.reportHref} className={linkClass}>
          {s.report}
        </Link>
      </li>
      {CONTACT_EMAIL && (
        <li>
          <a href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(s.feedbackSubject)}`} className={linkClass}>
            {s.feedback}
          </a>
        </li>
      )}
    </>
  );
}

function Column({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <nav aria-label={title}>
      <h2 className="text-sm font-semibold">{title}</h2>
      <ul className="mt-3 space-y-2">{children}</ul>
    </nav>
  );
}

function LinkItems({ links }: { links: readonly { label: string; href: string }[] }) {
  return links.map((l) => (
    <li key={l.href}>
      <IntentLink href={l.href} className={linkClass}>
        {l.label}
      </IntentLink>
    </li>
  ));
}

async function BottomBar() {
  const year = await currentYear();
  return (
    <div className="mt-10 space-y-4 border-t border-border pt-6">
      <ul className="max-w-3xl space-y-1.5 text-xs leading-relaxed text-muted">
        {t.notices.map((notice) => (
          <li key={notice}>
            <InlineText text={notice} />
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted">
          {OPERATOR_NAME ? fill(t.rights, { year, operator: OPERATOR_NAME }) : (
            <>
              {fill(t.rights, { year, operator: "" }).replace(" .", ".")} <Todo>{t.todoOperator}</Todo>
            </>
          )}
        </p>
        <div className="flex items-center gap-2 text-xs text-muted">
          <span>{t.theme}</span>
          <ThemeToggle />
        </div>
      </div>
    </div>
  );
}

/** Full footer (landing page): four columns and the bottom bar. Slim (legal pages): one row of links and the bottom bar. */
export default function SiteFooter({ variant = "full" }: { variant?: "full" | "slim" }) {
  const c = t.columns;
  return (
    <footer className="border-t border-border">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        {variant === "full" ? (
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
            <div className="max-w-xs">
              <Link href="/" className="rounded-full text-xl font-bold tracking-tight">
                UniShare
              </Link>
              <p className="mt-3 text-sm leading-relaxed text-muted">{t.about}</p>
            </div>
            <Column title={c.product.title}>
              <LinkItems links={c.product.links} />
            </Column>
            <Column title={c.legal.title}>
              <LinkItems links={c.legal.links} />
            </Column>
            <Column title={c.support.title}>
              <SupportLinks />
            </Column>
          </div>
        ) : (
          <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
            <div>
              <Link href="/" className="rounded-full text-lg font-bold tracking-tight">
                UniShare
              </Link>
              <p className="mt-2 max-w-xs text-sm text-muted">{t.about}</p>
            </div>
            <nav aria-label={c.legal.title}>
              <ul className="flex flex-wrap gap-x-5 gap-y-2">
                <LinkItems links={c.legal.links} />
                <SupportLinks />
              </ul>
            </nav>
          </div>
        )}
        <BottomBar />
      </div>
    </footer>
  );
}
