import SiteHeader from "@/components/landing/SiteHeader";
import { landing } from "@/lib/landing";

/** The landing page and the legal pages: their own top bar and footer, no app sidebar or upload panel. */
export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only z-50 rounded-full bg-primary px-4 py-2 text-sm font-medium text-on-primary focus:not-sr-only focus:fixed focus:left-4 focus:top-3"
      >
        {landing.nav.skip}
      </a>
      <SiteHeader />
      {children}
    </div>
  );
}
