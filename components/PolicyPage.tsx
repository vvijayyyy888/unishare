import Link from "next/link";
import { COPYRIGHT_EMAIL } from "@/lib/moderation";
import type { PolicyPage as Policy } from "@/lib/policy-text";

/** Renders a policy (rules, copyright, privacy, terms) from its data, with the draft notice, TODO markers and the contact address. */
export default function PolicyPage({ policy, showContact = false }: { policy: Policy; showContact?: boolean }) {
  return (
    <article className="mx-auto max-w-3xl">
      <p className="mb-6 rounded-xl border border-dashed border-field-border bg-subtle px-4 py-2.5 text-sm text-muted">
        <strong className="text-foreground">Draft for legal review, not legal advice.</strong> It describes how UniShare works today.
      </p>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">{policy.title}</h1>
      <p className="mt-2 text-sm text-muted">
        Last updated <time dateTime={policy.updated}>{policy.updated}</time>
      </p>
      <p className="mt-6 text-base leading-relaxed sm:text-lg">{policy.intro}</p>

      <nav aria-label="On this page" className="mt-6 flex flex-wrap gap-1.5">
        {policy.sections.map((s) => (
          <a key={s.id} href={`#${s.id}`} className="rounded-full border border-border px-3 py-1 text-xs font-medium text-muted hover:bg-subtle hover:text-foreground">
            {s.heading}
          </a>
        ))}
      </nav>

      <div className="mt-8 space-y-10">
        {policy.sections.map((s) => (
          <section key={s.id} id={s.id} className="scroll-mt-24">
            <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">{s.heading}</h2>
            <div className="mt-3 space-y-3 leading-relaxed">
              {group(s.body).map((block, i) =>
                Array.isArray(block) ? (
                  <ul key={i} className="list-disc space-y-1.5 pl-6">
                    {block.map((item, j) => (
                      <li key={j}>{item}</li>
                    ))}
                  </ul>
                ) : block.startsWith("TODO:") ? (
                  <p key={i} className="rounded-xl border border-danger-border bg-danger-soft px-3.5 py-2.5 text-sm">
                    <strong className="font-semibold text-danger">TODO:</strong>
                    {block.slice("TODO:".length)}
                  </p>
                ) : (
                  <p key={i}>{block}</p>
                ),
              )}
            </div>
            {showContact && s.id === "contact" && <ContactAddress />}
          </section>
        ))}
      </div>

      <p className="mt-12 border-t border-border pt-6 text-sm text-muted">
        See also the{" "}
        {policy.related.map((r, i) => (
          <span key={r.href}>
            {i > 0 && (i === policy.related.length - 1 ? " and the " : ", the ")}
            <Link href={r.href} className="link">
              {r.label}
            </Link>
          </span>
        ))}
        .
      </p>
    </article>
  );
}

function ContactAddress() {
  return (
    <p className="mt-4 rounded-2xl border border-border bg-subtle px-4 py-3 text-sm">
      {COPYRIGHT_EMAIL ? (
        <>
          Copyright contact:{" "}
          <a href={`mailto:${COPYRIGHT_EMAIL}`} className="link font-medium">
            {COPYRIGHT_EMAIL}
          </a>
        </>
      ) : (
        <>
          <strong className="text-danger">TODO:</strong> set <code className="rounded bg-card px-1 font-mono text-xs">NEXT_PUBLIC_COPYRIGHT_EMAIL</code> in
          the environment to show the copyright contact address here.
        </>
      )}
    </p>
  );
}

/** Consecutive "- " lines become one bullet list. */
function group(body: string[]): (string | string[])[] {
  const out: (string | string[])[] = [];
  for (const line of body) {
    if (line.startsWith("- ")) {
      const last = out.at(-1);
      if (Array.isArray(last)) last.push(line.slice(2));
      else out.push([line.slice(2)]);
    } else out.push(line);
  }
  return out;
}
