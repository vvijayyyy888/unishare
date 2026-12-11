import type { Metadata } from "next";
import { Suspense } from "react";
import LoginForm from "@/components/auth/LoginForm";
import Logo from "@/components/Logo";

export const metadata: Metadata = { title: "Log in · UniShare" };

export default function LoginPage() {
  // The form reads ?next= with useSearchParams, which needs a Suspense boundary.
  return (
    <>
      <Logo variant="hero" className="mb-8" />
      <Suspense>
        <LoginForm />
      </Suspense>
    </>
  );
}
