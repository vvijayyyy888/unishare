import type { Metadata } from "next";
import InlineScript from "@/components/InlineScript";
import AuthDialogHost from "@/components/landing/AuthDialogHost";
import LandingMotion from "@/components/landing/LandingMotion";
import { landingScript } from "@/components/landing/landing-script";
import SiteFooter from "@/components/landing/SiteFooter";
import CtaBand from "@/components/landing/sections/CtaBand";
import Faq from "@/components/landing/sections/Faq";
import Features from "@/components/landing/sections/Features";
import FeatureTour from "@/components/landing/sections/FeatureTour";
import Hero from "@/components/landing/sections/Hero";
import HowItWorks from "@/components/landing/sections/HowItWorks";
import Showcase from "@/components/landing/sections/Showcase";
import { landing } from "@/lib/landing";
import "@/components/landing/landing.css";

const { title, description } = landing.meta;

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: "/" },
  // The share image comes from opengraph-image.tsx and twitter-image.tsx next to this page.
  openGraph: { type: "website", url: "/", siteName: "UniShare", title, description },
  twitter: { card: "summary_large_image", title, description },
};

/** The landing page. Static and the same for everyone; its header offers "Open app" to someone signed in. */
export default function LandingPage() {
  return (
    <>
      {/* Before anything paints: lets the sections below fade in as they're reached. */}
      <InlineScript html={landingScript} />
      <main id="main" data-landing="" className="flex-1">
        <Hero />
        <Features />
        <HowItWorks />
        <FeatureTour />
        <Showcase />
        <Faq />
        <CtaBand />
      </main>
      <SiteFooter />
      <LandingMotion />
      <AuthDialogHost />
    </>
  );
}
