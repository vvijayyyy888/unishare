"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Tooltip } from "./SidebarToggle";

type NavId = "home" | "browse" | "books" | "library" | "my-uploads" | "upload" | "convert";

const ITEMS: { id: NavId; href: string; label: string; icon: React.ReactNode }[] = [
  {
    id: "home",
    href: "/home",
    label: "Home",
    // House
    icon: <path d="M3.5 10.5 12 3.5l8.5 7M5.5 9v10.5a1 1 0 0 0 1 1H10V15h4v5.5h3.5a1 1 0 0 0 1-1V9" />,
  },
  {
    id: "browse",
    href: "/browse",
    label: "Browse",
    icon: (
      <>
        <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
        <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
        <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
        <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
      </>
    ),
  },
  {
    id: "books",
    href: "/books",
    label: "Books",
    // Open book
    icon: <path d="M12 6.5C10.4 5.1 8 4.5 3.5 4.5v13c4.5 0 6.9.6 8.5 2 1.6-1.4 4-2 8.5-2v-13c-4.5 0-6.9.6-8.5 2zm0 0v13" />,
  },
  {
    id: "library",
    href: "/library",
    label: "Library",
    // Bookmark: what you saved
    icon: <path d="M6.5 3.5h11a1 1 0 0 1 1 1V21l-6.5-4.2L5.5 21V4.5a1 1 0 0 1 1-1z" />,
  },
  {
    id: "my-uploads",
    href: "/my-uploads",
    label: "My uploads",
    // Folder with a person: your own files
    icon: (
      <>
        <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
        <circle cx="12" cy="12.5" r="1.8" />
        <path d="M8.8 17.2a3.4 3.4 0 0 1 6.4 0" />
      </>
    ),
  },
  {
    id: "upload",
    href: "/upload",
    label: "Upload",
    icon: <path d="M12 15V4m0 0-4 4m4-4 4 4M4.5 15v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3" />,
  },
  {
    id: "convert",
    href: "/convert",
    label: "Convert files",
    icon: <path d="M4 8h13m0 0-3.5-3.5M17 8l-3.5 3.5M20 16H7m0 0 3.5-3.5M7 16l3.5 3.5" />,
  },
];

function activeFor(pathname: string, from: string | null): NavId | undefined {
  // A material opened from My uploads (or right after uploading) or from the Library belongs there.
  if (pathname.startsWith("/materials/")) return from === "mine" ? "my-uploads" : from === "library" ? "library" : "browse";
  if (pathname === "/home") return "home";
  if (pathname === "/browse") return "browse";
  if (pathname.startsWith("/books")) return "books";
  if (pathname.startsWith("/my-uploads")) return "my-uploads";
  if (pathname.startsWith("/library")) return "library";
  if (pathname.startsWith("/upload")) return "upload";
  if (pathname.startsWith("/convert")) return "convert";
  return undefined;
}

function Items({ active, onNavigate }: { active?: NavId; onNavigate?: () => void }) {
  return (
    <ul className="space-y-1">
      {ITEMS.map((item) => {
        const isActive = item.id === active;
        return (
          <li key={item.id} className="group relative">
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={isActive ? "page" : undefined}
              className={`sidebar-item flex items-center gap-3 rounded-full px-4 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? "bg-sidebar-active text-sidebar-active-foreground"
                  : "text-muted hover:bg-subtle hover:text-foreground"
              }`}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="h-5 w-5 shrink-0"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                {item.icon}
              </svg>
              <span className="sidebar-label">{item.label}</span>
            </Link>
            {/* With the sidebar collapsed to icons, the name shows beside the icon (globals.css). */}
            <Tooltip side="right" className="sidebar-tip" decorative>
              {item.label}
            </Tooltip>
          </li>
        );
      })}
    </ul>
  );
}

export default function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const from = useSearchParams().get("from");
  return <Items active={activeFor(usePathname(), from)} onNavigate={onNavigate} />;
}

/** Fallback without active highlighting, rendered while the pathname resolves. */
export function StaticSidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  return <Items onNavigate={onNavigate} />;
}
