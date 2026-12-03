/** A section's eyebrow, title and intro, all centred. The title's id labels the section. */
export default function SectionHeading({
  id,
  eyebrow,
  title,
  text,
}: {
  id: string;
  eyebrow: string;
  title: string;
  text?: string;
}) {
  return (
    <div className="mx-auto max-w-2xl text-center" data-reveal="">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">{eyebrow}</p>
      <h2 id={id} className="lp-h2 mt-3 font-semibold tracking-tight">
        {title}
      </h2>
      {text && <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-muted sm:text-lg">{text}</p>}
    </div>
  );
}
