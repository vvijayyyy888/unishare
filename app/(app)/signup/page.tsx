import type { Metadata } from "next";
import { Suspense } from "react";
import SignupForm from "@/components/auth/SignupForm";
import Logo from "@/components/Logo";

export const metadata: Metadata = { title: "Sign up · UniShare" };

export default function SignupPage() {
  // The form reads ?next= with useSearchParams, which needs a Suspense boundary.
  return (
    <>
      <Logo variant="hero" className="mb-8" />
      <Suspense>
        <SignupForm />
      </Suspense>
    </>
  );
}
