import Link from "next/link";
import { Suspense } from "react";
import SidebarNav, { StaticSidebarNav } from "./SidebarNav";

/** Desktop sidebar. On phones the same nav lives in MobileNav's drawer. */
export default function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex">
      <div className="flex h-14 items-center px-6">
        <Link href="/" className="rounded-full text-xl font-bold tracking-tight">
          UniShare
        </Link>
      </div>
      <nav aria-label="Main" className="px-3 py-4">
        {/* usePathname suspends on dynamic routes under Cache Components */}
        <Suspense fallback={<StaticSidebarNav />}>
          <SidebarNav />
        </Suspense>
      </nav>
    </aside>
  );
}
