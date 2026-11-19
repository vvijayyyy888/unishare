import Link from "next/link";
import { Fragment } from "react";

/**
 * Text from lib/landing.ts with its [label](/path) links turned into real links.
 * Internal paths use Link; mailto: and outside links open normally (outside ones
 * in a new tab, with rel="noopener noreferrer").
 */
export default function InlineText({ text, linkClassName = "link" }: { text: string; linkClassName?: string }) {
  const parts = text.split(/(\[[^\]]+\]\([^)\s]+\))/g);
  return (
    <>
      {parts.map((part, i) => {
        const m = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
        if (!m) return <Fragment key={i}>{part}</Fragment>;
        const [, label, href] = m;
        if (href.startsWith("/")) {
          return (
            <Link key={i} href={href} className={linkClassName}>
              {label}
            </Link>
          );
        }
        const external = /^https?:/.test(href);
        return (
          <a key={i} href={href} className={linkClassName} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
            {label}
          </a>
        );
      })}
    </>
  );
}
