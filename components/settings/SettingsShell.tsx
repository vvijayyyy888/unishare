"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const SECTIONS = [
  {
    id: "general",
    href: "/settings/general",
    label: "General",
    hint: "Theme, text size and font",
    icon: <path d="M4 7h9m4 0h3M4 17h3m4 0h9M15 4.5v5M9 14.5v5" />,
  },
  {
    id: "account",
    href: "/settings/account",
    label: "Account",
    hint: "Profile, password, sign out",
    icon: (
      <>
        <circle cx="12" cy="8.5" r="3.5" />
        <path d="M5 19.5a7 7 0 0 1 14 0" />
      </>
    ),
  },
  {
    id: "feedback",
    href: "/settings/feedback",
    label: "Feedback",
    hint: "Tell us what to fix or add",
    icon: <path d="M5 5.5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-4.5 3.5v-3.5H5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z" />,
  },
] as const;

/**
 * Settings: with enough room, the list of sections on the left and the open section on the right (room
 * is counted in rem, so larger text needs more; otherwise the list sits above the section); on
 * phones the list first (/settings), then each section on its own screen with a way back. /settings
 * itself shows General beside the list on wide screens.
 */
export default function SettingsShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isIndex = pathname === "/settings";
  const open = SECTIONS.find((s) => pathname === s.href || pathname.startsWith(`${s.href}/`))?.id ?? (isIndex ? "general" : undefined);

  return (
    <div className="@container mx-auto max-w-5xl">
      {/* On a phone a section shows its own title instead (this one stays for screen readers). */}
      <h1 className={`text-3xl font-semibold tracking-tight ${isIndex ? "" : "max-md:sr-only"}`}>Settings</h1>
      <div className="mt-6 grid gap-6 @2xl:grid-cols-[13rem_minmax(0,1fr)] @2xl:gap-10">
        <nav aria-label="Settings sections" className={isIndex ? "" : "max-md:hidden"}>
          <ul className="space-y-1">
            {SECTIONS.map((s) => {
              const current = pathname === s.href || pathname.startsWith(`${s.href}/`);
              const shown = open === s.id;
              return (
                <li key={s.id}>
                  <Link
                    href={s.href}
                    aria-current={current ? "page" : undefined}
                    className={`flex min-h-12 items-center gap-3 rounded-2xl px-4 py-2.5 text-sm font-medium transition-colors max-md:border max-md:border-border max-md:bg-card ${
                      shown ? "md:bg-sidebar-active md:text-sidebar-active-foreground" : "text-muted hover:bg-subtle hover:text-foreground max-md:text-foreground"
                    }`}
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      {s.icon}
                    </svg>
                    <span className="min-w-0 flex-1">
                      {s.label}{" "}
                      <span className="block text-xs font-normal text-muted md:hidden">{s.hint}</span>
                    </span>
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-muted md:hidden" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m9 6 6 6-6 6" />
                    </svg>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className={isIndex ? "max-md:hidden" : ""}>
          {!isIndex && (
            <Link href="/settings" className="mb-4 inline-flex min-h-11 items-center gap-1.5 rounded-full pr-3 text-sm font-medium text-muted hover:text-foreground md:hidden">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m15 6-6 6 6 6" />
              </svg>
              Settings
            </Link>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}
