import { landing } from "@/lib/landing";
import InlineText from "../InlineText";
import SectionHeading from "../SectionHeading";
import { estimatedHeight } from "../section-size";

/** An accordion of native <details>: keyboard accessible, and announced as expanded or collapsed. */
export default function Faq() {
  const t = landing.faq;
  return (
    <section id={t.id} aria-labelledby={`${t.id}-title`} className="scroll-mt-16 border-t border-border lp-section" style={estimatedHeight([625, 603], 750, 753)}>
      <div className="lp-pad mx-auto max-w-3xl px-4 py-20 sm:px-6 sm:py-28">
        <SectionHeading id={`${t.id}-title`} eyebrow={t.eyebrow} title={t.title} />
        <div className="mt-12 divide-y divide-border rounded-3xl border border-border bg-card" data-reveal="">
          {t.items.map((item) => (
            <details key={item.q} name="faq" className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 rounded-3xl px-6 py-5 [&::-webkit-details-marker]:hidden">
                <h3 className="text-base font-semibold">{item.q}</h3>
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </summary>
              <p className="px-6 pb-6 text-sm leading-relaxed text-muted">
                <InlineText text={item.a} />
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
