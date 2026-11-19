import type { Metadata } from "next";
import PolicyPage from "@/components/PolicyPage";
import { TERMS } from "@/lib/policy-text";

export const metadata: Metadata = { title: "Terms of service · UniShare", alternates: { canonical: "/terms" } };

export default function TermsPage() {
  return <PolicyPage policy={TERMS} />;
}
