import Link from "next/link";
import InlineScript from "@/components/InlineScript";
import Logo from "@/components/Logo";
import ThemeToggle from "@/components/ThemeToggle";
import { landing } from "@/lib/landing";
import { sessionHintScript } from "@/lib/session-hint";
import { HeaderAuth, HeaderMenu, ScrollWatcher } from "./HeaderClient";

const HEADER_ID = "site-header";

/** The landing and legal pages' top bar: logo, section links, the colour theme switch, Log in (a pop-up on the landing page) and Start free, or Open app when signed in, and a menu on phones (with the theme switch at its top, and Log in). */
export default function SiteHeader() {
  const t = landing.nav;
  return (
    <>
      {/* Before the header paints: someone signed in isn't shown Log in first. */}
      <InlineScript html={sessionHintScript} />
      <ScrollWatcher headerId={HEADER_ID} />
      <header id={HEADER_ID} className="site-header sticky top-0 z-40">
        <div className="relative mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <Link href="/" aria-label={t.home} className="rounded-full max-md:flex max-md:min-h-11 max-md:items-center">
            {/* A little smaller below 1024 px, to leave the buttons their room. */}
            <Logo className="max-lg:text-lg" />
          </Link>
          <nav aria-label="Main" className="hidden md:block">
            <ul className="flex items-center gap-1">
              {t.links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="rounded-full px-3 py-2 text-sm font-medium text-muted transition-colors hover:text-foreground">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="ml-auto flex items-center gap-1.5">
            <div className="mr-2 hidden md:block">
              <ThemeToggle />
            </div>
            <HeaderAuth t={t} />
            <HeaderMenu t={t} />
          </div>
        </div>
      </header>
    </>
  );
}
