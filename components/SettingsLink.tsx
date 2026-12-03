"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Tooltip } from "./SidebarToggle";

/** A gear: eight teeth and a hub. */
export function GearIcon({ className = "h-5 w-5 shrink-0" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10.1 4.9 L10.6 2.5 L13.4 2.5 L13.9 4.9 L15.7 5.7 L17.7 4.3 L19.7 6.3 L18.3 8.4 L19.1 10.1 L21.5 10.6 L21.5 13.4 L19.1 13.9 L18.3 15.6 L19.7 17.7 L17.7 19.7 L15.7 18.3 L13.9 19.1 L13.4 21.5 L10.6 21.5 L10.1 19.1 L8.4 18.3 L6.3 19.7 L4.3 17.7 L5.7 15.6 L4.9 13.9 L2.5 13.4 L2.5 10.6 L4.9 10.1 L5.7 8.3 L4.3 6.3 L6.3 4.3 L8.3 5.7 Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function Item({ active, onNavigate }: { active: boolean; onNavigate?: () => void }) {
  return (
    <Link
      href="/settings"
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-3 rounded-full px-4 py-2.5 text-sm font-medium transition-colors ${
        active ? "bg-sidebar-active text-sidebar-active-foreground" : "text-muted hover:bg-subtle hover:text-foreground"
      }`}
    >
      <GearIcon />
      Settings
    </Link>
  );
}

/** Settings, at the bottom of the sidebar and of the phone menu, highlighted while you're in it. */
export function SettingsNavItem({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return <Item active={pathname === "/settings" || pathname.startsWith("/settings/")} onNavigate={onNavigate} />;
}

/** Shown while the pathname resolves (no highlighting). */
export function StaticSettingsNavItem({ onNavigate }: { onNavigate?: () => void }) {
  return <Item active={false} onNavigate={onNavigate} />;
}

/**
 * Settings while the sidebar is closed (wide screens): an icon at the bottom left with a tooltip,
 * where the sidebar's Settings item would be. Shown by CSS from data-sidebar="closed" (globals.css).
 */
export function SettingsShortcut() {
  return (
    <div className="settings-shortcut group fixed bottom-4 left-3 z-30 hidden">
      <Link
        href="/settings"
        aria-label="Settings"
        className="grid h-9 w-9 place-items-center rounded-full text-muted outline-none hover:bg-subtle hover:text-foreground focus-visible:ring-2 focus-visible:ring-foreground"
      >
        <GearIcon />
      </Link>
      <Tooltip side="right">Settings</Tooltip>
    </div>
  );
}
