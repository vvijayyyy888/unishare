import Logo from "@/components/Logo";

/** The app's loading screen: shown in the page's place while it is on its way. */
export default function Loading() {
  return (
    <div role="status" className="flex min-h-[50vh] flex-col items-center justify-center">
      <Logo variant="hero" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}
