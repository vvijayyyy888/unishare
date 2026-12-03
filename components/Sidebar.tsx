import { Suspense } from "react";
import IntentLink from "./landing/IntentLink";
import { SettingsNavItem, StaticSettingsNavItem } from "./SettingsLink";
import SidebarNav, { StaticSidebarNav } from "./SidebarNav";

/**
 * Desktop sidebar. On phones the same nav lives in MobileNav's drawer. Its
 * toggle (SidebarToggle) is fixed at the top-left, over this header; collapsing
 * narrows the sidebar to a rail of icons, each named by a tooltip (see
 * .app-sidebar in globals.css).
 */
export default function Sidebar() {
  return (
    <aside
      id="app-sidebar"
      aria-label="Sidebar"
      className="app-sidebar sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex"
    >
      {/* Room on the left for the fixed sidebar toggle. */}
      <div className="app-sidebar-head flex h-14 items-center pl-14 pr-6">
        {/* The landing page for visitors; proxy.ts sends signed-in users on to Browse. Preloaded only on intent. */}
        <IntentLink href="/" className="app-sidebar-brand rounded-full text-xl font-bold tracking-tight">
          UniShare
        </IntentLink>
      </div>
      <nav aria-label="Main" className="px-3 py-4">
        {/* usePathname suspends on dynamic routes under Cache Components */}
        <Suspense fallback={<StaticSidebarNav />}>
          <SidebarNav />
        </Suspense>
      </nav>
      {/* Settings, at the bottom left. */}
      <div className="app-sidebar-foot mt-auto border-t border-sidebar-border px-3 py-3">
        <Suspense fallback={<StaticSettingsNavItem />}>
          <SettingsNavItem />
        </Suspense>
      </div>
    </aside>
  );
}
