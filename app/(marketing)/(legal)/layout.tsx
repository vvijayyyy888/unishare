import SiteFooter from "@/components/landing/SiteFooter";

/** Community rules, copyright, privacy, terms and licenses: readable width and the slim footer. */
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
        {children}
      </main>
      <SiteFooter variant="slim" />
    </>
  );
}
